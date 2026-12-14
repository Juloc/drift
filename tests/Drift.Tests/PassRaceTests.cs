using System.Net.WebSockets;
using System.Text.Json;
using System.Text.RegularExpressions;
using Drift.Play;
using Drift.Race;
using Drift.Relay;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace Drift.Tests;

/// <summary>
/// A race inside a room of the Sakura pass, judged by the server (docs/PLAN-SAKURA-ONLINE.md slice 5a). The rig is the pass's real relay (its checks, its
/// frames) and the hub on a test clock: every driver is a session of the relay with a peer that keeps the texts, and drives by pose frames as a page does.
/// </summary>
public class PassRaceTests
{
    static readonly RaceTrack Track = PassTrack.Load();

    /// <summary>The centre line of the track file: its first point lies just after the start line, its last just before it.</summary>
    static readonly List<(double X, double Z)> Centre = Load();
    static List<(double X, double Z)> Load()
    {
        using var doc = JsonDocument.Parse(File.ReadAllText(Path.Combine(Repo.Root, "game", "sakura", "track.json")));
        return [.. doc.RootElement.GetProperty("centre").EnumerateArray().Select(p => (p[0].GetDouble(), p[1].GetDouble()))];
    }

    const string Start1 = """{"t":"race.start","laps":1}""", Start3 = """{"t":"race.start","laps":3}""", Join = """{"t":"race.join"}""", Decline = """{"t":"race.decline"}""";

    /// <summary>A socket's other end: keeps the texts (the hub may send from another thread once a result is stored).</summary>
    sealed class Peer : ITextPeer
    {
        readonly List<string> texts = [];
        /// <summary>The last snapshot the relay sent this socket (the poses of the others), null before the first.</summary>
        public byte[]? Snapshot;
        public void Send(ReadOnlySpan<byte> frame) { if (frame.Length > 0 && frame[0] == Wire.Snapshot) Snapshot = frame.ToArray(); }
        public byte? Closed;
        public void Close(byte reason) { Closed = reason; }
        public void SendText(string text) { lock (texts) texts.Add(text); }
        public List<string> Raw { get { lock (texts) return [.. texts]; } }
        public List<JsonElement> All(string type) => [.. Raw.Select(t => JsonDocument.Parse(t).RootElement).Where(j => j.GetProperty("t").GetString() == type)];
        public JsonElement? Last(string type) => All(type) is { Count: > 0 } a ? a[^1] : null;
        public int Count(string type) => All(type).Count;
        /// <summary>The race of the last room message: its phase, or null when no race is on.</summary>
        public string? Phase => Last("room")!.Value.GetProperty("race") is { ValueKind: JsonValueKind.Object } r ? r.GetProperty("phase").GetString() : null;
    }

    sealed class FakeResults : IPassResults
    {
        public List<(Guid Who, int Laps, int Ms, int Score, int Car)> Written { get; } = [];
        public Task<PassJudged> RecordCheckedAsync(Guid owner, string map, int laps, int ms, int score, int car, CancellationToken ct = default)
        {
            Assert.Equal("sakura", map);
            lock (Written) Written.Add((owner, laps, ms, score, car));
            return Task.FromResult(new PassJudged(new PassResult(map, laps, ms, score, car, 1, true, DateTimeOffset.UnixEpoch), true, true));
        }
    }

    sealed class Driver(Guid id, Session s, Peer peer, string? key)
    {
        public readonly Guid Id = id; public readonly Session S = s; public readonly Peer Peer = peer; public readonly string? Key = key;
        public byte Seq; public double X, Z;
        public int Slot => Peer.Last("grid")!.Value.GetProperty("slot").GetInt32();
    }

    sealed class Rig
    {
        public readonly FakeTime Time = new();
        public readonly WorldRelay Relay;
        public readonly PassHub Hub;
        public readonly FakeResults Results = new();
        /// <summary>What the hub paid: who, the race's name, the judged drift points and the place.</summary>
        public readonly List<(Guid Who, string Race, int Points, int Place)> Paid = [];
        public readonly Dictionary<string, Driver> People = [];
        /// <summary>Who drives sideways all the way: the nose this many rad off the way driven, and saying so (an honest slide, so it scores).</summary>
        public readonly Dictionary<string, double> Slide = [];
        /// <summary>Bits every pose of this rig carries on top of its own flags (the pass's ghost bit, 32).</summary>
        public byte Extra;

        public Rig(IPassResults? results = null, PassHub.RacePay? pay = null)
        {
            Relay = new WorldRelay(Time, PassEndpoint.Options, new Random(1));
            Relay.SetSpawn(PassEndpoint.SpawnX, PassEndpoint.SpawnZ, PassEndpoint.SpawnRadius);   // as the endpoint sets it: a respawn is taken only at the grid
            Hub = new PassHub(Time, Track, results ?? Results, PassEndpoint.Options.Top, (who, race, points, place, ct) => { lock (Paid) Paid.Add((who, race, points, place)); return pay?.Invoke(who, race, points, place, ct) ?? Task.CompletedTask; });
            Hub.Follow(Relay);
            Time.Advance(100);
        }

        public Peer this[string who] => People[who].Peer;

        public Driver Arrive(string name, string? key = null, bool guest = false, int car = 0)
        {
            var peer = new Peer();
            var s = Relay.Join(peer, "192.0.2." + (People.Count + 1), car, name, 3, worldKey: key)!;
            var d = People[name] = new Driver(Guid.NewGuid(), s, peer, key);
            Hub.Joined(s, d.Id, s.Name, guest, key, 16);
            return d;
        }

        /// <summary>The socket closes, as the endpoint does it: out of the relay, then out of the hub.</summary>
        public void Leave(string who) { Relay.Leave(People[who].S); Hub.Left(People[who].S); }
        public void Say(string who, string json) => Hub.OnText(People[who].S, json);
        public void Pass(double seconds) { for (var i = (int)Math.Round(seconds * 10); i > 0; i--) { Time.Advance(0.1); Hub.Tick(); } }
        /// <summary>One fifteenth of a second, the time between two poses of a page.</summary>
        public void Frame() { Time.Advance(1.0 / 15); Hub.Tick(); }

        /// <summary>A pose frame through the relay's own checks (the hub only ever sees what the relay accepted).</summary>
        public void Pose(string who, double x, double z, double h, double vf = 0, double beta = 0, byte flags = 0)
        {
            var d = People[who];
            var f = new byte[Wire.PoseLength]; f[0] = Wire.Pose; f[1] = ++d.Seq;
            Wire.Put16(f, 2, (int)Math.Round(x * 20)); Wire.Put16(f, 4, (int)Math.Round(z * 20));
            Wire.Put16(f, 6, (int)Math.Round(((h % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) / (2 * Math.PI) * 65536) & 0xFFFF); Wire.Put16(f, 8, (int)Math.Round(vf * 50));
            f[10] = (byte)(sbyte)Math.Round(beta / (Math.PI / 128)); f[12] = (byte)(flags | Extra);
            var before = Relay.Stats.Accepted;
            Relay.OnMessage(d.S, f);
            Assert.True(Relay.Stats.Accepted == before + 1, $"the relay refused a pose of {who} at {x:0.0}, {z:0.0}");
            d.X = x; d.Z = z;
        }

        /// <summary>What the page does with the grid message: the relay's respawn, then the car on its slot, standing.</summary>
        public void ToSlot(string who)
        {
            var g = Track.Grid[People[who].Slot];
            Relay.OnMessage(People[who].S, [Wire.Respawn, 0]);
            Pose(who, g.X, g.Z, g.H);
        }

        /// <summary>The first starts, the others join, everybody else in that room declines; the grid; everybody on its slot; the countdown. Returns when the race is on.</summary>
        public void ToTheStart(string start, params string[] racers)
        {
            Say(racers[0], start);
            foreach (var r in racers.Skip(1)) Say(r, Join);
            foreach (var (name, d) in People) if (!racers.Contains(name) && d.Key == People[racers[0]].Key) Say(name, Decline);
            Pass(1.2);
            foreach (var r in racers) ToSlot(r);
            Pass(3.3);
            Assert.All(racers, r => Assert.NotNull(this[r].Last("go")));
        }

        /// <summary>
        /// The way round the loop from where a driver stands: over the line, `laps` times round the centre line, and over the line again.
        /// `ahead`: how many points of the centre line already lie behind a driver who stands past the line.
        /// </summary>
        public List<(double X, double Z, double H)> Loops(string who, int laps, double speed, int ahead = 0)
        {
            var way = new List<(double X, double Z)> { (People[who].X, People[who].Z) };
            for (var l = 0; l < laps; l++) way.AddRange(l == 0 ? Centre.Skip(ahead) : Centre);
            way.Add(Centre[0]); way.Add(Centre[1]);
            return RaceTrackTests.Sample(way, speed / 15);
        }

        /// <summary>Everybody drives its way at its speed, 15 poses a second; the first pose is the car standing where it is, as a page sends it before it moves.</summary>
        public void Drive(Dictionary<string, (double Speed, List<(double X, double Z, double H)> Way)> runs)
        {
            var n = runs.Values.Max(r => r.Way.Count);
            for (var i = 0; i < n; i++)
            {
                foreach (var (who, (speed, way)) in runs)
                {
                    if (i >= way.Count) continue;
                    var slide = i == 0 ? 0 : Slide.GetValueOrDefault(who);
                    Pose(who, way[i].X, way[i].Z, way[i].H + slide, i == 0 ? 0 : speed * Math.Cos(slide), slide, (byte)(slide > 0 ? 2 : 0));
                }
                Frame();
            }
        }

        public void DriveLaps(int laps, params (string Who, double Speed)[] racers) => Drive(racers.ToDictionary(r => r.Who, r => (r.Speed, Loops(r.Who, laps, r.Speed))));
    }

    static List<JsonElement> Rows(Peer p) => [.. p.Last("result")!.Value.GetProperty("rows").EnumerateArray()];
    static string?[] Names(Peer p) => [.. Rows(p).Select(r => r.GetProperty("name").GetString())];
    static string? Code(JsonElement? m) => m is { } j && j.TryGetProperty("code", out var c) ? c.GetString() : null;

    [Fact]
    public void Two_drivers_race_from_the_invitation_to_the_result_and_back_to_free_drive()
    {
        var rig = new Rig();
        var ada = rig.Arrive("ada", car: 4); var ben = rig.Arrive("ben", car: 7); rig.Arrive("cem");
        rig.Pose("ada", Centre[100].X, Centre[100].Z, 0);                       // somewhere on the road, in free drive
        Assert.Null(rig["ada"].Phase);

        // the invitation: the starter waits, the others are asked, the room's message says a race is being made
        rig.Say("ada", Start3);
        var wait = rig["ada"].Last("race.wait")!.Value;
        Assert.Equal((3, 10000), (wait.GetProperty("laps").GetInt32(), wait.GetProperty("ms").GetInt32()));
        Assert.Equal("ada", rig["ben"].Last("race.invite")!.Value.GetProperty("by").GetString());
        Assert.Equal(3, rig["cem"].Last("race.invite")!.Value.GetProperty("laps").GetInt32());
        Assert.Equal(0, rig["ada"].Count("race.invite"));
        Assert.Equal("invite", rig["cem"].Phase);
        rig.Say("ben", Join);
        Assert.NotNull(rig["ben"].Last("race.joined"));
        rig.Pass(0.5);
        Assert.Equal(0, rig["ada"].Count("grid"));                               // cem has not answered: the invitation runs on
        rig.Say("cem", Decline);
        rig.Pass(0.7);

        // the grid: each racer gets its slot from the track file, the rest of the room is told a race is on
        var grid = rig["ben"].Last("grid")!.Value;
        Assert.Equal((0, 1), (ada.Slot, ben.Slot));
        Assert.Equal((Track.Grid[1].X, Track.Grid[1].Z, Track.Grid[1].H, 3), (grid.GetProperty("x").GetDouble(), grid.GetProperty("z").GetDouble(), grid.GetProperty("h").GetDouble(), grid.GetProperty("laps").GetInt32()));
        Assert.Equal(["ada", "ben"], grid.GetProperty("racers").EnumerateArray().Select(e => e.GetString()));
        Assert.Equal([(int)ada.S.Id, ben.S.Id], grid.GetProperty("ids").EnumerateArray().Select(e => e.GetInt32()));
        Assert.Equal(2, rig["cem"].Last("race.busy")!.Value.GetProperty("n").GetInt32());
        Assert.Equal(0, rig["cem"].Count("grid"));
        Assert.Equal("grid", rig["cem"].Phase);
        rig.Pass(2);
        Assert.Equal(0, rig["ada"].Count("count"));                              // nobody is on its slot yet: no countdown
        rig.ToSlot("ada"); rig.ToSlot("ben");

        // the countdown: three, two, one, go, a second apart, only for the racers
        rig.Pass(0.2);
        Assert.Equal([3], rig["ada"].All("count").Select(c => c.GetProperty("n").GetInt32()));
        rig.Pass(2.5);
        Assert.Equal([3, 2, 1], rig["ben"].All("count").Select(c => c.GetProperty("n").GetInt32()));
        Assert.Equal(0, rig["ada"].Count("go"));
        rig.Pass(0.6);
        Assert.Equal(1, rig["ada"].Count("go"));
        Assert.Equal((0, 0), (rig["cem"].Count("count"), rig["cem"].Count("go")));
        Assert.Equal("racing", rig["cem"].Phase);

        // the race: three laps each, ada a little faster; the laps, the position and the finish come from the server
        rig.DriveLaps(3, ("ada", 60), ("ben", 54));
        Assert.Equal([1, 2, 3], rig["ada"].All("lap").Select(l => l.GetProperty("lap").GetInt32()));
        Assert.Equal(3, rig["ben"].Count("lap"));
        Assert.All(rig["ada"].All("lap"), l => Assert.InRange(l.GetProperty("ms").GetInt32(), 40_000, 41_500));   // 2449 m at 60 m/s
        var prog = rig["ben"].Last("prog")!.Value;
        Assert.Equal((2, 2, 3), (prog.GetProperty("pos").GetInt32(), prog.GetProperty("of").GetInt32(), prog.GetProperty("laps").GetInt32()));
        Assert.Equal(1, rig["ada"].Last("finish")!.Value.GetProperty("pos").GetInt32());
        Assert.Equal(2, rig["ben"].Last("finish")!.Value.GetProperty("pos").GetInt32());

        // the result: both rows to both racers, stored first as results the server judged
        rig.Pass(0.2);
        var rows = Rows(rig["ben"]);
        Assert.Equal(["ada", "ben"], Names(rig["ada"]));
        Assert.Equal(3, rig["ada"].Last("result")!.Value.GetProperty("laps").GetInt32());
        Assert.InRange(rows[0].GetProperty("ms").GetInt32(), 3 * 40_000, 3 * 41_500);
        Assert.True(rows[0].GetProperty("ms").GetInt32() < rows[1].GetProperty("ms").GetInt32());
        Assert.Equal((4, 7), (rows[0].GetProperty("car").GetInt32(), rows[1].GetProperty("car").GetInt32()));
        Assert.All(rows, r => Assert.True(r.GetProperty("clean").GetBoolean() && !r.GetProperty("dnf").GetBoolean() && r.GetProperty("newRace").GetBoolean()));
        Assert.Equal((10.0, 7.0), (rows[0].GetProperty("points").GetDouble(), rows[1].GetProperty("points").GetDouble()));   // driven straight: no drift points
        Assert.Equal([(ada.Id, 3, rows[0].GetProperty("ms").GetInt32(), 0, 4), (ben.Id, 3, rows[1].GetProperty("ms").GetInt32(), 0, 7)], rig.Results.Written);
        Assert.Equal([(ada.Id, 0, 1), (ben.Id, 0, 2)], rig.Paid.Select(p => (p.Who, p.Points, p.Place)));   // each is paid once, by its place and its judged points
        Assert.Equal(32, Assert.Single(rig.Paid.Select(p => p.Race).Distinct()).Length);                    // one name for this race, the same for both
        Assert.Equal((0, 0, 0), (rig["cem"].Count("result"), rig["cem"].Count("lap"), rig["cem"].Count("prog")));
        Assert.Equal("result", rig["cem"].Phase);

        // back: after 15 s the racers are free again, the room has no race, and it rests 20 s before the next invitation
        rig.Pass(14);
        Assert.Equal(0, rig["ada"].Count("back"));
        rig.Pass(1.2);
        Assert.Equal((1, 1, 0), (rig["ada"].Count("back"), rig["ben"].Count("back"), rig["cem"].Count("back")));
        Assert.Contains("\"race\":null,", rig["cem"].Raw[^1]);
        rig.Say("cem", Start1);
        var refused = rig["cem"].Last("race.refused")!.Value;
        Assert.Equal(PassHub.RaceWait, Code(refused));
        Assert.InRange(refused.GetProperty("wait").GetInt32(), 1, 20);
        Assert.Equal(1, rig["ada"].Count("race.invite") + rig["ada"].Count("race.wait"));
        rig.Pass(20.1);
        rig.Say("cem", Start1);
        Assert.Equal(1, rig["cem"].Last("race.wait")!.Value.GetProperty("laps").GetInt32());
        Assert.Equal("cem", rig["ada"].Last("race.invite")!.Value.GetProperty("by").GetString());
    }

    [Fact]
    public void Eight_drivers_race_a_ninth_is_told_the_race_is_full_and_the_room_watches()
    {
        var rig = new Rig();
        var racers = Enumerable.Range(1, 8).Select(i => "r" + i).ToArray();
        foreach (var r in racers) rig.Arrive(r);
        rig.Arrive("nina"); rig.Arrive("otto");
        rig.Say("r1", """{"t":"race.start","laps":2}""");                        // only 1 or 3: anything else is the track's three
        Assert.Equal(3, rig["r1"].Last("race.wait")!.Value.GetProperty("laps").GetInt32());
        foreach (var r in racers.Skip(1)) rig.Say(r, Join);
        rig.Say("nina", Join);                                                   // the ninth
        Assert.Equal(PassHub.RaceFull, Code(rig["nina"].Last("race.refused")));
        Assert.Equal(0, rig["nina"].Count("race.joined"));
        rig.Say("otto", Decline);
        rig.Pass(1.2);
        Assert.Equal(Enumerable.Range(0, 8), racers.Select(r => rig.People[r].Slot));
        Assert.Equal(8, rig["r8"].Last("grid")!.Value.GetProperty("ids").GetArrayLength());
        Assert.Equal(8, rig["nina"].Last("race.busy")!.Value.GetProperty("n").GetInt32());
        rig.Say("nina", Join);                                                   // the invitation is over
        Assert.Equal(PassHub.RaceClosed, Code(rig["nina"].Last("race.refused")));
        foreach (var r in racers) rig.ToSlot(r);
        rig.Pass(3.3);
        Assert.All(racers, r => Assert.Equal(1, rig[r].Count("go")));

        // three laps, each a little slower than the one before: the order of the finish is the order of the speeds, every racer gets its own place
        rig.Drive(racers.Select((r, i) => (r, Speed: 70.0 - i)).ToDictionary(x => x.r, x => (x.Speed, rig.Loops(x.r, 3, x.Speed))));
        rig.Pass(0.2);
        Assert.Equal(Enumerable.Range(1, 8), racers.Select(r => rig[r].Last("finish")!.Value.GetProperty("pos").GetInt32()));
        Assert.All(racers, r => Assert.Equal(racers, Names(rig[r])));
        Assert.All(racers, r => Assert.Equal(3, rig[r].Count("lap")));
        Assert.Equal(Enumerable.Range(1, 8), Rows(rig["r5"]).Select(r => r.GetProperty("pos").GetInt32()));
        Assert.Equal([10.0, 7, 5, 4, 3, 2, 1, 1], Rows(rig["r5"]).Select(r => r.GetProperty("points").GetDouble()));
        Assert.Equal(racers.Select(r => rig.People[r].Id), rig.Results.Written.Select(w => w.Who));
        // the two who are not in the race drove on in the same room and got nothing of it but the room's own message
        foreach (var watcher in new[] { "nina", "otto" })
            Assert.Equal((0, 0, 0, 0, 0, 0), (rig[watcher].Count("grid"), rig[watcher].Count("count"), rig[watcher].Count("go"), rig[watcher].Count("lap"), rig[watcher].Count("result"), rig[watcher].Count("back")));
        Assert.Equal("result", rig["otto"].Phase);
        Assert.Equal(8, rig["otto"].Last("room")!.Value.GetProperty("race").GetProperty("ids").GetArrayLength());
    }

    [Fact]
    public void Two_rooms_race_at_the_same_time_and_an_invitation_never_reaches_another_world()
    {
        var rig = new Rig();
        rig.Arrive("ada"); rig.Arrive("ben");
        rig.Arrive("cem", "room:7"); rig.Arrive("dan", "room:7"); rig.Arrive("eve", "room:7");
        rig.Say("ada", Start1);
        rig.Say("cem", Start1);                                                  // the other room is not "busy": it has its own race
        Assert.Equal((1, 0), (rig["ada"].Count("race.wait"), rig["ada"].Count("race.invite")));
        Assert.Equal((1, 0), (rig["cem"].Count("race.wait"), rig["cem"].Count("race.busy")));
        Assert.Equal(["ada"], rig["ben"].All("race.invite").Select(m => m.GetProperty("by").GetString()));
        Assert.Equal(["cem"], rig["dan"].All("race.invite").Select(m => m.GetProperty("by").GetString()));
        Assert.Equal(["cem"], rig["eve"].All("race.invite").Select(m => m.GetProperty("by").GetString()));
        rig.Say("ben", Join); rig.Say("dan", Join); rig.Say("eve", Decline);
        rig.Pass(1.2);
        Assert.Equal((0, 1), (rig.People["cem"].Slot, rig.People["dan"].Slot));  // both rooms use the same grid: cars of two worlds never meet
        Assert.Equal(["cem", "dan"], rig["dan"].Last("grid")!.Value.GetProperty("racers").EnumerateArray().Select(e => e.GetString()));
        foreach (var r in new[] { "ada", "ben", "cem", "dan" }) rig.ToSlot(r);
        rig.Pass(3.3);
        rig.Say("eve", Start1);                                                  // a race is on in her room: two in it, not four
        Assert.Equal((PassHub.RaceBusy, 2), (Code(rig["eve"].Last("race.busy")), rig["eve"].Last("race.busy")!.Value.GetProperty("n").GetInt32()));
        rig.DriveLaps(1, ("ada", 60), ("ben", 55), ("cem", 66), ("dan", 50));
        rig.Pass(0.2);
        Assert.Equal(["ada", "ben"], Names(rig["ben"]));
        Assert.Equal(["cem", "dan"], Names(rig["cem"]));
        Assert.Equal(1, rig["ada"].Last("finish")!.Value.GetProperty("pos").GetInt32());   // first of her race, though cem was faster next door
        Assert.Equal(2, rig["dan"].Last("finish")!.Value.GetProperty("pos").GetInt32());
        Assert.Equal((1, 1), (rig["ada"].Count("result"), rig["dan"].Count("result")));
        Assert.Empty(rig.Results.Written);                                       // a race of one lap is shown, never stored and never paid
        Assert.Empty(rig.Paid);
        Assert.All(Rows(rig["ada"]), r => Assert.False(r.GetProperty("newRace").GetBoolean()));
    }

    [Fact]
    public void A_start_before_the_countdown_ends_is_refused_the_run_is_unclean_and_never_stored()
    {
        var rig = new Rig();
        foreach (var n in new[] { "ada", "ben", "cem", "dan" }) rig.Arrive(n);
        rig.Say("ada", Start3);
        foreach (var n in new[] { "ben", "cem", "dan" }) rig.Say(n, Join);
        rig.Pass(1.2);
        foreach (var n in new[] { "ada", "ben", "cem", "dan" }) rig.ToSlot(n);
        rig.Pass(1.6);
        Assert.Equal([3, 2], rig["ada"].All("count").Select(c => c.GetProperty("n").GetInt32()));
        rig.Say("ben", Start3);                                                  // no second race into the countdown
        Assert.Equal((PassHub.RaceBusy, 4), (Code(rig["ben"].Last("race.busy")), rig["ben"].Last("race.busy")!.Value.GetProperty("n").GetInt32()));

        // the last second and a half before "go": ben drives off, cem creeps forward saying it stands, dan rolls 2 m and stands again, ada waits
        GridSlot b = Track.Grid[1], c = Track.Grid[2], d = Track.Grid[3];
        foreach (var n in new[] { "ada", "ben", "cem", "dan" }) { var g = Track.Grid[rig.People[n].Slot]; rig.Pose(n, g.X, g.Z, g.H); }   // standing, as a page sends it twice a second
        rig.Frame();
        for (var i = 1; i <= 20; i++)
        {
            rig.Pose("ben", b.X + Math.Sin(b.H) * i, b.Z + Math.Cos(b.H) * i, b.H, 15);
            rig.Pose("cem", c.X + Math.Sin(c.H) * i * 0.14, c.Z + Math.Cos(c.H) * i * 0.14, c.H);
            var roll = Math.Min(i, 4) * 0.5;
            rig.Pose("dan", d.X + Math.Sin(d.H) * roll, d.Z + Math.Cos(d.H) * roll, d.H, i <= 4 ? 7.5 : 0);
            rig.Frame();
        }
        Assert.Equal((0, 3), (rig["ada"].Count("go"), rig["ada"].Count("count")));
        rig.Pass(0.3);
        Assert.Equal(1, rig["ben"].Count("go"));

        rig.Drive(new()
        {
            ["ada"] = (60, rig.Loops("ada", 3, 60)), ["cem"] = (59, rig.Loops("cem", 3, 59)), ["dan"] = (58, rig.Loops("dan", 3, 58)),
            ["ben"] = (61, rig.Loops("ben", 3, 61, ahead: 3)),                   // ben is 20 m down the road already
        });
        rig.Pass(0.2);
        var rows = Rows(rig["ada"]).ToDictionary(r => r.GetProperty("name").GetString()!);
        Assert.Equal("ben", Names(rig["ada"])[0]);                               // first over the line, and it shows: but the run is not clean
        Assert.False(rows["ben"].GetProperty("clean").GetBoolean());             // 20 m from its slot at "go"
        Assert.False(rows["cem"].GetProperty("clean").GetBoolean());             // 2.8 m from its slot, but rolling at 2 m/s
        Assert.True(rows["dan"].GetProperty("clean").GetBoolean());              // 2 m from its slot and standing: inside the slack
        Assert.True(rows["ada"].GetProperty("clean").GetBoolean());
        Assert.All(rows.Values, r => Assert.False(r.GetProperty("dnf").GetBoolean()));
        Assert.Equal(new[] { rig.People["ada"].Id, rig.People["dan"].Id }.Order(), rig.Results.Written.Select(w => w.Who).Order());
        Assert.False(rows["ben"].GetProperty("newRace").GetBoolean());
        Assert.Equal(rig.Results.Written.Select(w => w.Who), rig.Paid.Select(p => p.Who));   // an unclean run is not paid either
        Assert.Equal([2, 4], rig.Paid.Select(p => p.Place));                                // and a clean one is paid by its place in the result
    }

    [Fact]
    public void A_racer_who_does_not_come_to_its_slot_is_out_and_stays_in_the_lobby()
    {
        var rig = new Rig();
        var ada = rig.Arrive("ada"); rig.Arrive("ben"); rig.Arrive("cem");
        rig.Pose("cem", Centre[120].X, Centre[120].Z, 0);
        rig.Say("ada", Start1); rig.Say("ben", Join); rig.Say("cem", Join);
        rig.Pass(1.2);
        rig.ToSlot("ada"); rig.ToSlot("ben");
        rig.Pass(9.5);
        Assert.Equal((0, 0), (rig["ada"].Count("count"), rig["cem"].Count("back")));   // the grid waits ten seconds for cem
        rig.Pass(0.6);
        Assert.Equal(PassHub.RaceOffGrid, Code(rig["cem"].Last("back")));
        Assert.Equal(1, rig["ada"].Count("count"));
        Assert.Equal([(int)ada.S.Id, rig.People["ben"].S.Id], rig["cem"].Last("room")!.Value.GetProperty("race").GetProperty("ids").EnumerateArray().Select(e => e.GetInt32()));
        rig.Pass(3.3);
        Assert.Equal((1, 0, 0), (rig["ben"].Count("go"), rig["cem"].Count("count"), rig["cem"].Count("go")));
        rig.DriveLaps(1, ("ada", 60), ("ben", 55));
        rig.Pass(0.2);
        Assert.Equal(["ada", "ben"], Names(rig["ada"]));
        Assert.Equal(0, rig["cem"].Count("result"));
    }

    [Fact]
    public void Nobody_on_the_grid_ends_the_race_and_the_room_rests()
    {
        var rig = new Rig();
        rig.Arrive("ada"); rig.Arrive("ben");
        rig.Say("ada", Start1); rig.Say("ben", Decline);
        rig.Pass(1.2);
        Assert.Equal("grid", rig["ben"].Phase);
        rig.Pass(10.1);
        Assert.Equal(PassHub.RaceOffGrid, Code(rig["ada"].Last("back")));
        Assert.Null(rig["ben"].Phase);
        rig.Say("ben", Start1);                                                  // no invitation after invitation: the room rests
        Assert.Equal(PassHub.RaceWait, Code(rig["ben"].Last("race.refused")));
        rig.Pass(20.1);
        rig.Say("ada", Start1);                                                  // and one person starts one race in 30 s (hers was 31.4 s ago)
        Assert.Equal(2, rig["ada"].Count("race.wait"));
    }

    [Fact]
    public void Gates_in_the_wrong_order_or_skipped_do_not_count_a_lap()
    {
        var rig = new Rig();
        rig.Arrive("ada"); rig.Arrive("ben");
        rig.ToTheStart(Start1, "ada", "ben");

        // ada turns round and drives the whole loop the wrong way: every gate from behind, the line too
        GridSlot a = Track.Grid[0];
        for (var i = 1; i <= 3; i++) { rig.Pose("ada", a.X, a.Z, a.H + i * Math.PI / 3); rig.Frame(); }
        var back = new List<(double X, double Z)> { (a.X, a.Z) };
        back.AddRange(Enumerable.Reverse(Centre)); back.Add(Centre[^1]); back.Add(Centre[^2]);
        // ben drives the loop, but round gate 3 instead of through it (25 m beside the road; the gate is 24 m wide), then a second loop on the road
        var g = Track.Gates[3];
        var at = Enumerable.Range(0, Centre.Count).MinBy(i => double.Hypot(Centre[i].X - g.Cx, Centre[i].Z - g.Cz));
        var cut = new List<(double X, double Z)> { (Track.Grid[1].X, Track.Grid[1].Z) };
        for (var i = 0; i < Centre.Count; i++)
        {
            var (p, q) = (Centre[Math.Max(i - 1, 0)], Centre[Math.Min(i + 1, Centre.Count - 1)]);
            var len = double.Hypot(q.X - p.X, q.Z - p.Z);
            var off = 25 * Math.Clamp(1 - (Math.Abs(i - at) - 2) / 5.0, 0, 1);
            cut.Add((Centre[i].X + (q.Z - p.Z) / len * off, Centre[i].Z - (q.X - p.X) / len * off));
        }
        var once = RaceTrackTests.Sample(cut, 4).Count;
        cut.AddRange(Centre); cut.Add(Centre[0]); cut.Add(Centre[1]);
        var bens = RaceTrackTests.Sample(cut, 4);

        rig.Drive(new() { ["ada"] = (60, RaceTrackTests.Sample(back, 4)), ["ben"] = (60, bens[..(once + 5)]) });
        Assert.Equal((0, 0), (rig["ada"].Count("lap"), rig["ben"].Count("lap")));   // a whole loop each, over the line: no lap
        var prog = rig["ben"].Last("prog")!.Value;
        Assert.Equal((1, 1), (prog.GetProperty("pos").GetInt32(), prog.GetProperty("lap").GetInt32()));   // ben got as far as gate 2, ada nowhere
        rig.Drive(new() { ["ben"] = (60, bens[(once + 5)..]) });
        var lap = Assert.Single(rig["ben"].All("lap"));                          // the second time round every gate was crossed in order: one lap, as long as both loops
        Assert.InRange(lap.GetProperty("ms").GetInt32(), 2 * 40_000, 2 * 42_500);
        Assert.Equal(1, rig["ben"].Count("finish"));
        rig.Pass(20.2);                                                          // ada has 20 s after the first finish
        var rows = Rows(rig["ada"]);
        Assert.Equal(["ben", "ada"], Names(rig["ada"]));
        Assert.True(rows[1].GetProperty("dnf").GetBoolean());
        Assert.Equal(JsonValueKind.Null, rows[1].GetProperty("ms").ValueKind);
        Assert.Equal(0.0, rows[1].GetProperty("points").GetDouble());
    }

    [Fact]
    public void A_claimed_finish_without_the_laps_is_refused()
    {
        var rig = new Rig();
        rig.Arrive("ada"); rig.Arrive("ben"); rig.Arrive("cem");
        rig.ToTheStart(Start3, "ada", "ben");
        rig.Say("ben", """{"t":"race.finish","laps":3,"ms":61000,"score":900000}""");
        Assert.Equal(PassHub.RaceNotFinished, Code(rig["ben"].Last("race.refused")));
        rig.Say("cem", """{"t":"race.finish"}""");                               // not even in the race
        Assert.Equal(PassHub.RaceNotFinished, Code(rig["cem"].Last("race.refused")));
        rig.DriveLaps(3, ("ada", 60));
        rig.Say("ada", """{"t":"race.finish"}""");                               // she is through by the server's count: nothing to refuse
        rig.Say("ben", """{"t":"race.finish","ms":1}""");
        Assert.Equal((0, 2, 0), (rig["ada"].Count("race.refused"), rig["ben"].Count("race.refused"), rig["ben"].Count("finish")));
        rig.Pass(20.2);
        var rows = Rows(rig["ben"]);
        Assert.Equal(["ada", "ben"], Names(rig["ben"]));
        Assert.Equal((true, JsonValueKind.Null, 0), (rows[1].GetProperty("dnf").GetBoolean(), rows[1].GetProperty("ms").ValueKind, rows[1].GetProperty("drift").GetInt32()));
        Assert.Equal([rig.People["ada"].Id], rig.Results.Written.Select(w => w.Who));
    }

    [Fact]
    public void The_time_limit_ends_a_run_nobody_finishes()
    {
        var rig = new Rig();
        rig.Arrive("ada"); rig.Arrive("ben");
        Assert.Equal(Track.LoopLength / 8, rig.Hub.LimitSeconds(1), 6);          // one lap at 8 m/s: about five minutes
        Assert.InRange(rig.Hub.LimitSeconds(3), 900, 930);
        rig.ToTheStart(Start1, "ada", "ben");
        rig.Pass(Math.Floor(rig.Hub.LimitSeconds(1)) - 1);                       // nobody drives
        Assert.Equal((0, "racing"), (rig["ada"].Count("result"), rig["ada"].Phase));
        Assert.InRange(rig["ada"].Last("prog")!.Value.GetProperty("ms").GetInt32(), 300_000, 306_000);
        rig.Pass(2);
        var rows = Rows(rig["ben"]);
        Assert.Equal(2, rows.Count);
        Assert.All(rows, r => Assert.True(r.GetProperty("dnf").GetBoolean()));
        Assert.Empty(rig.Results.Written);
        rig.Pass(15.2);
        Assert.Equal(1, rig["ada"].Count("back"));
        Assert.Null(rig["ada"].Phase);
    }

    [Fact]
    public void A_member_leaving_mid_race_is_dnf_and_the_others_still_get_their_result()
    {
        var rig = new Rig();
        var ada = rig.Arrive("ada"); var ben = rig.Arrive("ben"); rig.Arrive("cem"); rig.Arrive("dan"); rig.Arrive("eve");
        rig.Say("ada", Start1);
        foreach (var n in new[] { "ben", "cem", "dan" }) rig.Say(n, Join);
        rig.Say("eve", Decline);
        rig.Leave("dan");                                                        // gone before the grid: simply not in the race
        rig.Pass(1.2);
        Assert.Equal(["ada", "ben", "cem"], rig["ada"].Last("grid")!.Value.GetProperty("racers").EnumerateArray().Select(e => e.GetString()));
        foreach (var n in new[] { "ada", "ben", "cem" }) rig.ToSlot(n);
        rig.Pass(3.3);

        rig.Leave("ben");                                                        // the tab closes in the race
        Assert.Equal([(int)ada.S.Id, rig.People["cem"].S.Id], rig["eve"].Last("room")!.Value.GetProperty("race").GetProperty("ids").EnumerateArray().Select(e => e.GetInt32()));
        rig.Say("cem", """{"t":"race.leave"}""");                                // gives up, stays in the room
        Assert.Equal(1, rig["cem"].Count("back"));
        var texts = rig["cem"].Raw.Count(t => !t.StartsWith("{\"t\":\"room\""));
        rig.DriveLaps(1, ("ada", 60));
        rig.Pass(0.2);                                                           // everybody is through or out: the result does not wait 20 s
        var rows = Rows(rig["ada"]);
        Assert.Equal(["ada", "ben", "cem"], Names(rig["ada"]).Order());
        Assert.Equal("ada", rows[0].GetProperty("name").GetString());
        Assert.Equal(2, rows.Count(r => r.GetProperty("dnf").GetBoolean()));
        Assert.Equal((0, 0), (rig["ben"].Count("result"), rig["cem"].Count("result")));
        Assert.Equal(texts, rig["cem"].Raw.Count(t => !t.StartsWith("{\"t\":\"room\"")));   // out of the race: only the room's own message still comes
        Assert.Equal(1, ben.Peer.Count("go"));
    }

    [Fact]
    public void A_finished_run_is_kept_when_the_room_empties_before_the_result()
    {
        var rig = new Rig();
        var ada = rig.Arrive("ada"); rig.Arrive("ben");
        rig.ToTheStart(Start3, "ada", "ben");
        rig.DriveLaps(3, ("ada", 60));
        Assert.Equal(1, rig["ada"].Count("finish"));
        Assert.Equal(0, rig["ada"].Count("result"));                             // ben has 20 s
        rig.Leave("ada");
        rig.Leave("ben");                                                        // the last one of the room: the race is judged now
        Assert.Equal([ada.Id], rig.Results.Written.Select(w => w.Who));
        rig.Pass(1);                                                             // and the hub goes on without the room
        rig.Arrive("cem");
        Assert.Null(rig["cem"].Phase);
    }

    [Fact]
    public void A_late_joiner_is_invited_while_the_invitation_runs_and_watches_afterwards()
    {
        var rig = new Rig();
        rig.Arrive("ada"); rig.Arrive("ben");
        rig.Say("ada", Start1);
        rig.Pass(4);
        rig.Arrive("cem");
        Assert.Equal("invite", rig["cem"].Phase);
        Assert.InRange(rig["cem"].Last("room")!.Value.GetProperty("race").GetProperty("ms").GetInt32(), 5_900, 6_100);
        var invite = rig["cem"].Last("race.invite")!.Value;
        Assert.Equal(("ada", 1), (invite.GetProperty("by").GetString(), invite.GetProperty("laps").GetInt32()));
        Assert.InRange(invite.GetProperty("ms").GetInt32(), 5_900, 6_100);
        rig.Say("cem", Join); rig.Say("ben", Decline);
        rig.Pass(0.2);                                                           // everybody answered and the first second is long over
        Assert.Equal(1, rig.People["cem"].Slot);
        rig.Arrive("dan");
        Assert.Equal(("grid", 2, 0), (rig["dan"].Phase, rig["dan"].Last("race.busy")!.Value.GetProperty("n").GetInt32(), rig["dan"].Count("race.invite")));
    }

    [Fact]
    public void A_finished_race_pays_a_driver_with_an_account_once_and_a_guests_result_is_shown_not_stored_and_not_paid()
    {
        var rig = new Rig();
        var ada = rig.Arrive("ada"); rig.Arrive("gus", guest: true);
        rig.Slide["ada"] = rig.Slide["gus"] = 20 * Math.PI / 128;                // both slide all the way round: both score
        rig.ToTheStart(Start3, "ada", "gus");
        rig.DriveLaps(3, ("ada", 55), ("gus", 60));
        rig.Pass(0.2);
        var rows = Rows(rig["gus"]);
        Assert.Equal(["gus", "ada"], Names(rig["gus"]));                          // the guest won, and the result says so
        Assert.All(rows, r => Assert.True(r.GetProperty("clean").GetBoolean() && r.GetProperty("ms").GetInt32() > 0 && r.GetProperty("drift").GetInt32() > 100_000));
        Assert.Equal((false, true), (rows[0].GetProperty("newRace").GetBoolean(), rows[1].GetProperty("newRace").GetBoolean()));
        Assert.Equal([ada.Id], rig.Results.Written.Select(w => w.Who));
        // the payout: ada once, with the points the server judged and her place; nothing for the guest
        var paid = Assert.Single(rig.Paid);
        Assert.Equal((ada.Id, rows[1].GetProperty("drift").GetInt32(), 2), (paid.Who, paid.Points, paid.Place));
        rig.Pass(40);                                                            // the result, back, the rest: nothing is paid twice
        Assert.Single(rig.Paid);
    }

    [Fact]
    public async Task A_finished_race_is_stored_as_checked_and_pays_the_career_and_a_guests_does_neither()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        _ = app.Http();                                                          // the app starts and makes its tables
        var store = app.Services.GetRequiredService<PassResultStore>();          // the app's own store and the app's own payout (PassEndpoint.Pays, as Program.cs wires the hub)
        var rig = new Rig(store, PassEndpoint.Pays(app.Services.GetRequiredService<Drift.Careers.Career>()));
        var ada = rig.Arrive("ada", car: 6); var gus = rig.Arrive("gus", guest: true);
        rig.Slide["ada"] = rig.Slide["gus"] = 20 * Math.PI / 128;                // both slide all the way round: both score
        rig.ToTheStart(Start3, "ada", "gus");
        rig.DriveLaps(3, ("ada", 60), ("gus", 58));
        for (var i = 0; i < 500 && rig["ada"].Count("result") == 0; i++) { rig.Hub.Tick(); await Task.Delay(20, CancellationToken.None); }   // the result is stored first, then sent
        var rows = Rows(rig["ada"]);
        Assert.Equal(["ada", "gus"], Names(rig["ada"]));
        Assert.Equal((true, true, false), (rows[0].GetProperty("newRace").GetBoolean(), rows[0].GetProperty("newDrift").GetBoolean(), rows[1].GetProperty("newRace").GetBoolean()));
        var kept = (await store.GetAsync(ada.Id, "sakura", CancellationToken.None))!;
        Assert.Equal((true, 3, rows[0].GetProperty("ms").GetInt32(), rows[0].GetProperty("drift").GetInt32(), 6, 1), (kept.Checked, kept.Laps, kept.Ms, kept.Score, kept.Car, kept.Runs));
        Assert.True(kept.Score > 100_000);
        Assert.Equal(1L, await Base.Data.Db.ScalarAsync<long>(db.Data, "select count(*) from drift_pass_result", CancellationToken.None));
        // the career: ada's race wrote one line for its judged drift points and one for its place, under the race's own name; the guest has no line and no wallet
        var paid = Assert.Single(rig.Paid);
        Assert.Equal((ada.Id, kept.Score, 1), (paid.Who, paid.Points, paid.Place));
        Assert.Equal("drift,race_online", await Base.Data.Db.ScalarAsync<string>(db.Data,
            "select string_agg(reason, ',' order by reason) from drift_career_ledger where user_id = $1 and reference = $2 and amount > 0", CancellationToken.None, ada.Id, "race:" + paid.Race));
        Assert.Equal(0L, await Base.Data.Db.ScalarAsync<long>(db.Data, "select count(*) from drift_career_ledger where user_id <> $1", CancellationToken.None, ada.Id));
        Assert.Equal(0L, await Base.Data.Db.ScalarAsync<long>(db.Data, "select count(*) from drift_career where user_id = $1", CancellationToken.None, gus.Id));
    }

    [Fact]
    public async Task What_the_server_judged_replaces_the_pages_own_numbers_and_is_never_replaced_by_them()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        _ = app.Http();
        var store = app.Services.GetRequiredService<PassResultStore>();
        Guid ada = Guid.NewGuid(), ben = Guid.NewGuid();
        var ct = CancellationToken.None;
        Assert.False((await store.RecordAsync(ada, "sakura", 3, 100_000, 90_000, 1, ct)).Checked);                 // what a page claimed
        await store.RecordAsync(ben, "sakura", 3, 110_000, 80_000, 2, ct);
        var judged = await store.RecordCheckedAsync(ada, "sakura", 3, 250_000, 50_000, 4, ct);                     // the first judged race: slower, and it counts
        Assert.Equal((true, true, true, 250_000, 50_000, 4, 1), (judged.NewTime, judged.NewScore, judged.Row.Checked, judged.Row.Ms, judged.Row.Score, judged.Row.Car, judged.Row.Runs));
        var row = await store.RecordAsync(ada, "sakura", 3, 100_000, 99_999, 9, ct);                               // the page posts again: nothing of the judged row changes
        Assert.Equal((true, 250_000, 50_000, 4, 1), (row.Checked, row.Ms, row.Score, row.Car, row.Runs));
        judged = await store.RecordCheckedAsync(ada, "sakura", 3, 240_000, 40_000, 5, ct);                         // faster, fewer points
        Assert.Equal((true, false), (judged.NewTime, judged.NewScore));
        judged = await store.RecordCheckedAsync(ada, "sakura", 3, 260_000, 60_000, 6, ct);                         // slower, more points
        Assert.Equal((false, true), (judged.NewTime, judged.NewScore));
        row = (await store.GetAsync(ada, "sakura", ct))!;
        Assert.Equal((true, 240_000, 60_000, 5, 3), (row.Checked, row.Ms, row.Score, row.Car, row.Runs));
        var other = (await store.GetAsync(ben, "sakura", ct))!;                                                    // nobody else's row was touched
        Assert.Equal((false, 110_000, 80_000, 1), (other.Checked, other.Ms, other.Score, other.Runs));
    }

    [Fact]
    public async Task A_pages_post_is_never_paid_also_when_the_persons_row_is_a_judged_one()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var c = app.Http();
        var cookie = await app.SignedInAsync(c, "ada");
        var id = await Base.Data.Db.ScalarAsync<Guid>(db.Data, "select id from users where name = 'ada'", CancellationToken.None);
        var store = app.Services.GetRequiredService<PassResultStore>();
        await store.RecordCheckedAsync(id, "sakura", 3, 250_000, 0, 1);          // a judged race without drift points: nothing to pay, its line stays unused
        var posted = await c.SendAsync(app.Req(HttpMethod.Post, "/api/sakura/result", cookie, new { map = "sakura", laps = 3, ms = 200_000, score = 4_000_000, car = 2 }));
        Assert.Equal(System.Net.HttpStatusCode.OK, posted.StatusCode);
        var result = (await TestApp.Json(posted)).GetProperty("result");         // the judged row comes back unchanged, and the claimed score buys nothing
        Assert.Equal((true, 250_000, 0, 1), (result.GetProperty("checked").GetBoolean(), result.GetProperty("ms").GetInt32(), result.GetProperty("score").GetInt32(), result.GetProperty("runs").GetInt32()));
        Assert.Equal(0L, await Base.Data.Db.ScalarAsync<long>(db.Data, "select count(*) from drift_career_ledger", CancellationToken.None));
    }

    [Fact]
    public void The_score_of_a_run_is_the_judges_for_a_known_vector()
    {
        var rig = new Rig();
        rig.Arrive("ada"); rig.Arrive("bob");
        rig.ToTheStart(Start1, "ada", "bob");
        // Ada slides for four seconds: 60 poses 2 m apart along her slot's direction, the nose 20/128 of pi (0.49 rad) off it, saying exactly that angle
        // and the speed along the nose that goes with 30 m/s. Bob drives a straight line twice as fast and says he slides at 1.3 rad.
        const int steps = 60;
        const double vf = 26.46, dt = 0.066666;                                 // the wire carries 1/50 m/s; the test clock counts whole microseconds
        var angle = 20 * Math.PI / 128;
        GridSlot a = Track.Grid[0], b = Track.Grid[1];
        rig.Pose("ada", a.X, a.Z, a.H); rig.Pose("bob", b.X, b.Z, b.H);
        rig.Frame();
        for (var k = 1; k <= steps; k++)
        {
            rig.Pose("ada", a.X + Math.Sin(a.H) * 2 * k, a.Z + Math.Cos(a.H) * 2 * k, a.H + angle, vf, angle, 2);
            rig.Pose("bob", b.X + Math.Sin(b.H) * 4 * k, b.Z + Math.Cos(b.H) * 4 * k, b.H, 60, 1.3, 2);
            rig.Frame();
        }
        rig.Pass(1.1);
        // the pass's formula by hand: every step adds dt x speed x angle x combo x 27, the combo grows with the chain (dt x angle a step, times 0.94)
        var speed = vf / Math.Cos(angle);
        var expected = Enumerable.Range(1, steps).Sum(k => dt * speed * angle * (1 + 0.94 * k * dt * angle) * 27);
        Assert.InRange(expected, 2500, 4000);
        Assert.InRange(rig["ada"].Last("prog")!.Value.GetProperty("drift").GetInt32(), expected - 2, expected + 1);
        Assert.Equal(0, rig["bob"].Last("prog")!.Value.GetProperty("drift").GetInt32());   // a claimed angle the car did not drive scores nothing
    }

    [Fact]
    public void A_race_message_without_a_race_or_from_outside_the_room_changes_nothing()
    {
        var rig = new Rig();
        rig.Arrive("ada"); rig.Arrive("ben"); rig.Arrive("zoe", "room:9");
        rig.Say("ben", Join);                                                    // no invitation is open
        Assert.Equal(PassHub.RaceClosed, Code(rig["ben"].Last("race.refused")));
        rig.Say("ben", """{"t":"race.leave"}"""); rig.Say("ben", Decline);
        rig.Say("ada", """{"t":"race.start","solo":true}""");                    // a run alone is slice 5b: not answered, and nobody is invited
        Assert.Equal((0, 0), (rig["ada"].Count("race.wait"), rig["ben"].Count("race.invite")));
        rig.Say("ada", """{"t":"race.start","laps":"3; drop table","by":"zoe","room":"room:9"}""");   // only the type and a whole number of laps are read
        Assert.Equal(3, rig["ada"].Last("race.wait")!.Value.GetProperty("laps").GetInt32());
        Assert.Equal("ada", rig["ben"].Last("race.invite")!.Value.GetProperty("by").GetString());
        rig.Say("zoe", Join);                                                    // the other room has no race to join
        Assert.Equal(PassHub.RaceClosed, Code(rig["zoe"].Last("race.refused")));
        Assert.Equal(0, rig["zoe"].Count("race.invite"));
        // a hub without a track runs no races and still answers the room
        var plain = new PassHub(rig.Time);
        var peer = new Peer();
        var s = rig.Relay.Join(peer, "192.0.2.200", 0, "ida")!;
        plain.Joined(s, Guid.NewGuid(), s.Name, false, null, 16);
        plain.OnText(s, Start1); plain.Tick();
        Assert.Equal(["room"], peer.Raw.Select(t => JsonDocument.Parse(t).RootElement.GetProperty("t").GetString()));
    }

    [Fact]
    public void Every_failure_code_of_a_race_has_a_text_in_german_and_english()
    {
        Assert.Equal(6, PassHub.RaceCodes.Distinct().Count());
        foreach (var lang in new[] { "de", "en" })
        {
            var keys = Regex.Matches(File.ReadAllText(Path.Combine(Repo.Root, "src", "Drift", "wwwroot", "i18n", lang + ".js")), @"^\s*'([^']+)':", RegexOptions.Multiline).Select(m => m.Groups[1].Value).ToHashSet();
            foreach (var code in PassHub.RaceCodes) Assert.Contains("err." + code, keys);
        }
    }

    /// <summary>The pass's ghost bit (game/sakura/netcontact.js GHOST_FLAG): "this car can be driven through for now", a free bit of the pose's flags.</summary>
    const byte Ghost = 32;

    /// <summary>The flags of the car with this relay id in a snapshot frame (4 bytes of head, then 12 per car: the id and 11 pose bytes, the flags last); null when it is not in it.</summary>
    static byte? FlagsOf(byte[]? snapshot, int id)
    {
        if (snapshot is null) return null;
        for (var i = 0; i < snapshot[1]; i++) if (snapshot[4 + i * Wire.EntryLength] == id) return snapshot[4 + i * Wire.EntryLength + 11];
        return null;
    }

    /// <summary>One lap of two racers, one of them sliding all the way; every pose carries `extra` on top of its flags. Returns the result rows and what was stored.</summary>
    static (List<string> Rows, List<(int Laps, int Ms, int Score, int Car)> Stored, int Refused, byte? Seen) LapWith(byte extra)
    {
        var rig = new Rig { Extra = extra };
        var ada = rig.Arrive("ada", car: 4); rig.Arrive("ben", car: 7);
        rig.Slide["ada"] = 0.5;
        rig.ToTheStart(Start1, "ada", "ben");                                   // the cars stand on their slots through the countdown with the bit set: the start check
        rig.Relay.Tick();
        var seen = FlagsOf(rig["ben"].Snapshot, ada.S.Id);
        rig.DriveLaps(1, ("ada", 30), ("ben", 29));
        rig.Pass(1.5);
        return ([.. Rows(rig["ben"]).Select(r => r.GetRawText())], [.. rig.Results.Written.Select(w => (w.Laps, w.Ms, w.Score, w.Car))], (int)rig.Relay.Stats.Rejected, seen);
    }

    [Fact]
    public void A_pose_with_the_ghost_bit_is_taken_judged_and_scored_exactly_like_one_without_and_reaches_the_others_with_the_bit()
    {
        var plain = LapWith(0);
        var ghost = LapWith(Ghost);
        // the relay refused nothing, the start was clean, the lap counted, and the judge gave the same drift points: bit 5 is read by nobody on the server
        Assert.Equal(0, ghost.Refused);
        Assert.Equal(2, ghost.Rows.Count);
        Assert.All(ghost.Rows, r => Assert.Contains("\"dnf\":false,\"clean\":true", r));
        Assert.True(JsonDocument.Parse(ghost.Rows[0]).RootElement.GetProperty("drift").GetInt32() > 500, "the sliding racer scored nothing: " + ghost.Rows[0]);
        Assert.Equal(plain.Stored, ghost.Stored);
        Assert.Equal(plain.Rows, ghost.Rows);
        // and the others get the flags as they were sent
        Assert.Equal((byte)0, plain.Seen);
        Assert.Equal(Ghost, ghost.Seen);
    }

    [Fact]
    public void The_ghost_bit_next_to_the_impact_flag_ends_the_chain_like_the_impact_flag_alone_and_alone_it_ends_nothing()
    {
        // PoseJudge reads bit 2 (4) as "in an impact" and nothing else of the flags
        Assert.True(PoseJudge.Judge(0, 0, 0, 2, 0, 30, 0.4, (byte)(PoseJudge.ImpactFlag | Ghost), 1.0 / 15, 60).Hit);
        Assert.False(PoseJudge.Judge(0, 0, 0, 2, 0, 30, 0.4, Ghost, 1.0 / 15, 60).Hit);
        Assert.Equal(PoseJudge.Judge(0, 0, 0, 2, 0, 30, 0.4, 2, 1.0 / 15, 60), PoseJudge.Judge(0, 0, 0, 2, 0, 30, 0.4, (byte)(2 | Ghost), 1.0 / 15, 60));
    }

    [Fact]
    public void Sixteen_pages_asking_for_their_room_every_four_seconds_for_five_minutes_are_all_answered_and_nobody_else_hears_it()
    {
        // what net.js does to measure the way to the server and back: {"t":"room"} every 4 s from every page with somebody else in its world
        const string Ask = """{"t":"room"}""";
        var rig = new Rig();
        var names = Enumerable.Range(0, 16).Select(i => "p" + i).ToArray();
        foreach (var n in names) rig.Arrive(n);
        var raw = names.ToDictionary(n => n, n => rig[n].Raw.Count);
        var rooms = names.ToDictionary(n => n, n => rig[n].Count("room"));
        const int rounds = 75;                                                  // five minutes
        for (var r = 0; r < rounds; r++)
        {
            foreach (var n in names)
            {
                // the socket's own gate first, as RelayEndpoint does it: the text bucket and the address's budget
                Assert.True(rig.Relay.OnText(rig.People[n].S, Ask.Length), $"the relay refused the question of {n} in round {r}");
                rig.Say(n, Ask);
                rig.Pose(n, PassEndpoint.SpawnX, PassEndpoint.SpawnZ, 0);       // the page keeps sending its car too
            }
            rig.Pass(4);
        }
        Assert.Equal(0, rig.Relay.Stats.Rejected);
        foreach (var n in names)
        {
            Assert.Equal(rooms[n] + rounds, rig[n].Count("room"));              // every question answered (the hub reads 20 texts in 10 s), to the one who asked only
            Assert.Equal(raw[n] + rounds, rig[n].Raw.Count);                    // and nothing else was sent to anybody
            Assert.Null(rig[n].Closed);
            Assert.Null(rig[n].Phase);
        }
        Assert.StartsWith("""{"t":"room","kind":"lobby","n":16,"max":16,"race":null""", rig["p3"].Raw[^1]);   // the answer also names the place and the people since the places came
    }

    [Fact]
    public async Task Over_real_sockets_a_pose_with_the_ghost_bit_passes_the_door_and_the_other_page_gets_the_bit()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var c = app.Http();
        var adaCookie = await app.SignedInAsync(c, "ada");
        var benCookie = await app.MemberAsync(c, adaCookie, "ben");
        using var ada = await PassTests.Connect(app, PassEndpoint.Path + "?car=1", adaCookie);
        var welcome = await PassTests.Frame(ada, Wire.Welcome);
        Assert.NotNull(welcome);
        using var ben = await PassTests.Connect(app, PassEndpoint.Path + "?car=2", benCookie);
        Assert.NotNull(await PassTests.Frame(ben, Wire.Welcome));
        // a car nobody drives yet, standing on the grid: the page sends it with the ghost bit (net.js poseOf)
        byte? got = null;
        for (byte seq = 1; seq < 40 && got != Ghost; seq++)
        {
            var f = new byte[Wire.PoseLength]; f[0] = Wire.Pose; f[1] = seq;
            Wire.Put16(f, 2, (int)Math.Round(PassEndpoint.SpawnX * 20)); Wire.Put16(f, 4, (int)Math.Round(PassEndpoint.SpawnZ * 20));
            f[12] = Ghost;
            await ada.SendAsync(f, WebSocketMessageType.Binary, true, CancellationToken.None);
            await Task.Delay(100);
            got = FlagsOf(await PassTests.Frame(ben, Wire.Snapshot), welcome![1]);
        }
        Assert.Equal(Ghost, got);
        // and the room question is answered to the one who asked
        await PassTests.Say(ada, """{"t":"room"}""");
        Assert.Equal(2, (await Until(ada, "room", 8, m => m.GetProperty("n").GetInt32() == 2))!.Value.GetProperty("n").GetInt32());
    }

    /// <summary>Reads text frames of a real socket until one of the type comes (null: it did not come in time).</summary>
    static async Task<JsonElement?> Until(WebSocket ws, string type, int seconds = 8, Func<JsonElement, bool>? where = null)
    {
        var end = DateTime.UtcNow.AddSeconds(seconds);
        while (DateTime.UtcNow < end)
        {
            if (await PassTests.Text(ws, seconds) is not { } m) return null;
            if (m.GetProperty("t").GetString() == type && (where is null || where(m))) return m;
        }
        return null;
    }

    [Fact]
    public async Task Over_real_sockets_a_race_gets_from_the_invitation_to_go_and_ends_when_everybody_left_it()
    {
        await using var db = await TestDb.CreateAsync();
        await using var app = new TestApp(db);
        var c = app.Http();
        var adaCookie = await app.SignedInAsync(c, "ada");
        var benCookie = await app.MemberAsync(c, adaCookie, "ben");
        using var ada = await PassTests.Connect(app, PassEndpoint.Path + "?car=1", adaCookie);
        Assert.NotNull(await Until(ada, "room"));
        using var ben = await PassTests.Connect(app, PassEndpoint.Path + "?car=2", benCookie);
        Assert.NotNull(await Until(ben, "room"));

        await PassTests.Say(ada, Start1);
        Assert.NotNull(await Until(ada, "race.wait"));
        Assert.Equal("ada", (await Until(ben, "race.invite"))!.Value.GetProperty("by").GetString());
        await PassTests.Say(ben, Join);
        Assert.NotNull(await Until(ben, "race.joined"));
        // the hub's own clock runs: the grid comes a second after everybody answered
        var grids = new[] { (await Until(ada, "grid"))!.Value, (await Until(ben, "grid"))!.Value };
        Assert.Equal([0, 1], grids.Select(g => g.GetProperty("slot").GetInt32()));
        // each page puts its car on the slot: the relay's respawn, then the pose. The countdown starts only because these poses reach the hub through the relay
        foreach (var (ws, g) in new[] { (ada, grids[0]), (ben, grids[1]) })
        {
            await ws.SendAsync(new byte[] { Wire.Respawn, 0 }, WebSocketMessageType.Binary, true, CancellationToken.None);
            var f = new byte[Wire.PoseLength]; f[0] = Wire.Pose; f[1] = 1;
            Wire.Put16(f, 2, (int)Math.Round(g.GetProperty("x").GetDouble() * 20)); Wire.Put16(f, 4, (int)Math.Round(g.GetProperty("z").GetDouble() * 20));
            await ws.SendAsync(f, WebSocketMessageType.Binary, true, CancellationToken.None);
        }
        Assert.Equal(3, (await Until(ada, "count", 5))!.Value.GetProperty("n").GetInt32());
        Assert.NotNull(await Until(ada, "go"));
        Assert.NotNull(await Until(ben, "go"));
        // both give up: each is told "back" at once, and the room has no race any more
        await PassTests.Say(ben, """{"t":"race.leave"}""");
        Assert.NotNull(await Until(ben, "back"));
        await PassTests.Say(ada, """{"t":"race.leave"}""");
        Assert.NotNull(await Until(ada, "back"));
        Assert.NotNull(await Until(ada, "room", 8, m => m.GetProperty("race").ValueKind == JsonValueKind.Null));
    }
}
