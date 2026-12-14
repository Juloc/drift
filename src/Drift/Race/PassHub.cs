using System.Text.Json;
using Drift.Relay;

namespace Drift.Race;

/// <summary>One driver on the pass as the hub knows it. The person comes from the session behind the socket (SEC-03), never from a text the page sent.</summary>
public sealed record PassMember(Session Session, Guid Person, string Name, bool Guest);

/// <summary>
/// Who is in which room of the Sakura pass (docs/PLAN-SAKURA-ONLINE.md sections 1 and 2, slice 3). A room is one world of the pass's relay: a public world
/// (the start lobby), the world of a guest link, or the world of a private lobby (key <c>room:&lt;id&gt;</c>). The hub tells the members of a room, and only
/// them, how many are in it (<c>{"t":"room"}</c>), and it is the one place that reads the JSON text frames of the pass's socket.
/// It has no state outside its rooms: nothing here is global, so what happens in one room never reaches another (races review H1).
/// The relay is never called from in here, and the hub's lock is never held while the relay's is asked for.
/// With a track the hub also runs the races of its rooms (PassHub.Race.cs, slice 5a): one race per room, judged here from the poses the relay accepted.
/// </summary>
/// <param name="track">the pass's track (gates, grid, loop); without it the hub runs no races</param>
/// <param name="results">where a judged race of a person is kept; without it nothing is stored</param>
/// <param name="tops">top speed of each car of the pass, m/s (the relay's own list)</param>
/// <param name="pay">what a judged race pays a driver (the career); called beside the store, for the same drivers. Without it nothing is paid</param>
public sealed partial class PassHub(TimeProvider time, RaceTrack? track = null, IPassResults? results = null, double[]? tops = null, PassHub.RacePay? pay = null)
{
    /// <summary>The longest text a page may send, in bytes (the socket's own limit, checked here again).</summary>
    public const int MaxText = 512;
    /// <summary>How many texts of one socket are read in ten seconds; more are ignored (the relay counts every text as a frame of its own and ends a flood).</summary>
    public const int TextsPerWindow = 20;
    public const string Lobby = "lobby", Private = "private", Link = "link";
    /// <summary>The world key of a private lobby starts with this; any other key is a guest link's id.</summary>
    public const string RoomPrefix = "room:";

    sealed class Member(PassMember who) { public readonly PassMember Who = who; public int Texts; public long Since; }
    sealed class Room(string kind, int max)
    {
        public readonly string Kind = kind; public readonly int Max = max; public readonly List<Member> Members = [];
        /// <summary>The room's race, at most one at a time; when the last one ended the room rests until <see cref="RestUntil"/>, and who started one when (by person).</summary>
        public Race? Race; public double RestUntil = double.NegativeInfinity; public readonly Dictionary<Guid, double> Starts = [];
    }

    static readonly JsonDocumentOptions Shallow = new() { MaxDepth = 4 };
    readonly object gate = new();
    // by the relay's world number and its key together: a world number is used again after the world emptied, and a late "left" of the old world must not meet the new one
    readonly Dictionary<(int World, string? Key), Room> rooms = [];
    readonly Dictionary<Session, (int World, string? Key)> where = [];

    public static string KindOf(string? worldKey) => worldKey is null ? Lobby : worldKey.StartsWith(RoomPrefix, StringComparison.Ordinal) ? Private : Link;

    /// <summary>A socket joined the relay: the room learns it and everybody in the room gets the new count.</summary>
    public void Joined(Session s, Guid person, string name, bool guest, string? worldKey, int max)
    {
        lock (gate)
        {
            if (where.ContainsKey(s)) return;
            var at = (s.World, worldKey);
            if (!rooms.TryGetValue(at, out var room)) rooms[at] = room = new Room(KindOf(worldKey), max);
            var member = new Member(new PassMember(s, person, name, guest)) { Since = time.GetTimestamp() };
            room.Members.Add(member);
            where[s] = at;
            Tell(room);
            RaceSeenBy(room, member);   // a race that is on: an invitation while it runs, afterwards "busy" (plan 2 E)
        }
    }

    /// <summary>A socket is gone (closed, dropped, replaced): the others in its room get the new count. Safe for a socket the hub never saw.</summary>
    public void Left(Session s)
    {
        var after = new List<Action>();
        lock (gate)
        {
            if (!where.Remove(s, out var at) || !rooms.TryGetValue(at, out var room)) return;
            var member = room.Members.Find(m => m.Who.Session == s);
            room.Members.RemoveAll(m => m.Who.Session == s);
            if (member is not null) RaceLeftBy(room, member, after);   // in a race, leaving is "did not finish"
            if (room.Members.Count == 0) rooms.Remove(at); else Tell(room);
        }
        foreach (var a in after) a();
    }

    /// <summary>
    /// A text frame of a page. It is data from outside: at most <see cref="MaxText"/> bytes, a JSON object with a short type <c>t</c>, anything else is dropped
    /// without an answer. Who sent it is the socket's session; a name, an id or a room inside the text is never read. Nothing of the text is passed on to
    /// anybody: an answer is made by the hub and goes to the sender or to the sender's own room (a sign of the lobby names one of two fixed words, and
    /// the hub writes that word itself). Never throws.
    /// </summary>
    public void OnText(Session s, string text)
    {
        if (text.Length > MaxText || System.Text.Encoding.UTF8.GetByteCount(text) > MaxText) return;
        lock (gate)
        {
            if (!where.TryGetValue(s, out var at) || !rooms.TryGetValue(at, out var room)) return;
            var member = room.Members.Find(m => m.Who.Session == s);
            if (member is null) return;
            var now = time.GetTimestamp();
            if (time.GetElapsedTime(member.Since, now) > TimeSpan.FromSeconds(10)) { member.Since = now; member.Texts = 0; }
            if (++member.Texts > TextsPerWindow) return;
            string? type, sign = null; int? laps = null; var solo = false;
            try
            {
                using var doc = JsonDocument.Parse(text, Shallow);
                var root = doc.RootElement;
                type = root.ValueKind == JsonValueKind.Object && root.TryGetProperty("t", out var t) && t.ValueKind == JsonValueKind.String ? t.GetString() : null;
                if (type == "sign" && root.TryGetProperty("k", out var k) && k.ValueKind == JsonValueKind.String) sign = k.GetString();
                if (type == "race.start")   // the only message with fields: how many laps, and whether it is a run alone
                {
                    if (root.TryGetProperty("laps", out var l) && l.ValueKind == JsonValueKind.Number && l.TryGetInt32(out var n)) laps = n;
                    solo = root.TryGetProperty("solo", out var so) && so.ValueKind == JsonValueKind.True;
                }
            }
            // whatever a text from outside can raise ends here, not in the socket's handler: no JSON (JsonException), an escaped lone surrogate such as "\ud800"
            // (GetString: InvalidOperationException), a text that is no UTF-16 (ArgumentException). Nothing but the parse is inside, so no fault of our own is hidden.
            catch (Exception) { return; }
            switch (type)
            {
                case "room": Send(member.Who.Session, RoomMessage(room)); break;   // the page asks what its room is (after it missed the first message)
                // A sign of the lobby (docs/CONCEPT-GAME.md section 5): the horn or a headlight flash. The others of the room, and only they, learn which of the
                // two it was and from whom: the number the sender's car has in this world (the roster's id), taken from the socket.
                case "sign" when sign is "horn" or "flash":
                    var told = JsonSerializer.Serialize(new { t = "sign", k = sign, id = (int)member.Who.Session.Id });
                    foreach (var m in room.Members) if (m != member) Send(m.Who.Session, told);
                    break;
                // the race of the room (plan section 2 B, PassHub.Race.cs); a run alone (`solo`) comes with slice 5b and is not answered yet
                case "race.start": if (!solo) StartRace(room, member, laps); break;
                case "race.join": JoinRace(room, member); break;
                case "race.decline": DeclineRace(room, member); break;
                case "race.leave": LeaveRace(room, member); break;
                case "race.finish": ClaimFinish(room, member); break;
                // an unknown type is ignored
            }
        }
    }

    /// <summary>How many are in the world with this key right now (a private lobby or a link's world); 0 when nobody is.</summary>
    public int Count(string worldKey)
    {
        lock (gate) { var n = 0; foreach (var (at, room) in rooms) if (at.Key == worldKey) n += room.Members.Count; return n; }
    }

    string RoomMessage(Room room) => JsonSerializer.Serialize(new { t = "room", kind = room.Kind, n = room.Members.Count, max = room.Max, race = RaceOf(room) });

    void Tell(Room room)
    {
        var message = RoomMessage(room);
        foreach (var m in room.Members) Send(m.Who.Session, message);
    }

    static void Send(Session s, string message) { if (s.Peer is ITextPeer p) p.SendText(message); }
}
