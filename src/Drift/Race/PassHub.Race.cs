using System.Collections.Concurrent;
using System.Text.Json;
using Base.Core;
using Drift.Relay;

namespace Drift.Race;

/// <summary>
/// The races of the pass's rooms (docs/PLAN-SAKURA-ONLINE.md sections 2 B and 3, slice 5a). A race is an object of its room: the racers stay in their
/// world, on the same socket, and the hub follows the poses the relay accepted. One race per room at a time, any number of rooms at once (races review H1):
/// invitation (10 s, or 1 s once everybody answered), grid (each racer must stand on its slot, up to 10 s), countdown (3 s), racing, finishing (20 s after
/// the first finish), result (15 s), back to free drive, then the room rests 20 s. The server decides everything that counts: who is in, the start, gates
/// and laps (<see cref="RaceRun"/>), the drift score (<see cref="PoseJudge"/> and <see cref="PassScore"/>), the order and the result; a page can only ask
/// (start, join, decline, leave), and what it claims about its own run is never taken. Driven by <see cref="Tick"/>, ten times a second.
/// </summary>
public sealed partial class PassHub
{
    public enum RacePhase { Invite, Grid, Countdown, Racing, Finishing, Result }

    public const double InviteSeconds = 10, AnsweredSeconds = 1, GridSeconds = 10, CountSeconds = 3, FinishSeconds = 20, ResultSeconds = 15, RestSeconds = 20;
    /// <summary>One person starts at most one race in this many seconds.</summary>
    public const double StartGapSeconds = 30;
    public const int MaxRacers = 8;
    /// <summary>How far from its slot a racer may stand (m) and how fast it may be (m/s) when the countdown ends; more marks the run unclean (races review M8).</summary>
    public const double SlotMetres = 3, StartSpeed = 1;
    /// <summary>A run ends at its time limit: its laps at this speed (m/s) over the loop.</summary>
    public const double LimitSpeed = 8;

    /// <summary>
    /// The failures a page can be told, stable codes with a German and an English text (I18N-02): a race is already on in the room; the room rests or the
    /// person just started one (<c>wait</c> says how many seconds); no invitation is open; the race has its eight; the racer did not come to its slot;
    /// a finish the server has not counted.
    /// </summary>
    public const string RaceBusy = "race_busy", RaceWait = "race_wait", RaceClosed = "race_closed", RaceFull = "race_full", RaceOffGrid = "race_off_grid", RaceNotFinished = "race_not_finished";
    public static readonly string[] RaceCodes = [RaceBusy, RaceWait, RaceClosed, RaceFull, RaceOffGrid, RaceNotFinished];

    static readonly double[] PositionPoints = [10, 7, 5, 4, 3, 2, 1, 1];

    /// <summary>
    /// What a race the hub judged pays one of its drivers: <paramref name="race"/> names the race (made when it is judged, the same for all its drivers, never
    /// used again), <paramref name="driftPoints"/> are the judged points of this run, <paramref name="place"/> the place in the result. The hub calls it only for
    /// a driver whose result it stored: a person or a games account with a finished, clean run of the track's laps; never for a guest.
    /// </summary>
    public delegate Task RacePay(Guid person, string race, int driftPoints, int place, CancellationToken ct = default);

    sealed class Racer(Member member)
    {
        public readonly Member Member = member;
        public Session Session => Member.Who.Session;
        public int Slot;
        /// <summary>From the countdown on: the racer's run on the track (gates, laps, finish). Before that a racer who leaves is simply out.</summary>
        public Runner? Runner;
        public readonly PassScore Score = new();
        /// <summary>Not on its slot or not standing when the countdown ended: the run is shown, never stored.</summary>
        public bool Unclean;
        /// <summary>Left the race or the room after the countdown began: the row stays in the result, nothing more is sent.</summary>
        public bool Away;
        /// <summary>The last accepted pose: place, the relay's time, and how fast the car was (the larger of what it said and what it moved).</summary>
        public bool HasPose; public double X, Z, T, Speed;
    }

    sealed class Race(int laps, Member starter, double now)
    {
        public readonly int Laps = laps;
        public readonly Member Starter = starter;
        public RacePhase Phase = RacePhase.Invite;
        /// <summary>When the phase began, seconds on the hub's clock.</summary>
        public double Since = now;
        public readonly List<Racer> Racers = [];
        public readonly HashSet<Member> Answered = [];
        public RaceRun? Run;
        public int Count; public double LastProgress;
        /// <summary>The run is over and its result is being stored: nothing more is counted.</summary>
        public bool Judging;
    }

    readonly double[] tops = tops ?? [100];
    // the sessions in a race: only their poses are kept for the next tick (the relay calls from inside its own lock, so nothing else happens there)
    readonly ConcurrentDictionary<Session, byte> followed = new();
    readonly ConcurrentQueue<PoseSample> poses = new();

    double Now => time.GetTimestamp() / (double)time.TimestampFrequency;

    /// <summary>The hub follows the accepted poses of this relay (the pass's): those of racers are judged at the next <see cref="Tick"/>, with the relay's own receive time.</summary>
    public void Follow(WorldRelay relay) => relay.PoseAccepted += p => { if (followed.ContainsKey(p.Session)) poses.Enqueue(p); };

    // ---------- what a page may ask (called from OnText, inside the lock; the sender is the socket's member, never a name or an id in the text)

    /// <summary>The laps a page asked for, through the validator: 1 or the track's own number (3); anything else becomes the track's.</summary>
    int LapsOf(int? asked)
    {
        var v = new Validator();
        var n = v.Int("laps", asked, 1, track!.Laps);
        return v.Ok && (n == 1 || n == track.Laps) ? n : track.Laps;
    }

    void StartRace(Room room, Member me, int? laps)
    {
        if (track is null) return;
        var now = Now;
        if (room.Race is { } on) { Say(me, new { t = "race.busy", n = on.Racers.Count, code = RaceBusy }); return; }
        var wait = Math.Max(room.RestUntil, room.Starts.GetValueOrDefault(me.Who.Person, double.NegativeInfinity) + StartGapSeconds) - now;
        if (wait > 0) { Say(me, new { t = "race.refused", code = RaceWait, wait = (int)Math.Ceiling(wait) }); return; }
        foreach (var old in room.Starts.Where(kv => kv.Value + StartGapSeconds <= now).Select(kv => kv.Key).ToList()) room.Starts.Remove(old);
        room.Starts[me.Who.Person] = now;
        var race = room.Race = new Race(LapsOf(laps), me, now);
        Enter(race, me);
        var ms = (int)(InviteSeconds * 1000);
        foreach (var m in room.Members)
            if (m == me) Say(m, new { t = "race.wait", laps = race.Laps, ms });
            else Say(m, new { t = "race.invite", by = me.Who.Name, laps = race.Laps, ms });
        Tell(room);
    }

    void JoinRace(Room room, Member me)
    {
        if (room.Race is not { Phase: RacePhase.Invite } race) { Refuse(me, RaceClosed); return; }
        race.Answered.Add(me);
        if (race.Racers.Any(r => r.Member == me)) return;
        if (race.Racers.Count >= MaxRacers) { Refuse(me, RaceFull); return; }
        Enter(race, me);
        Say(me, new { t = "race.joined" });
    }

    static void DeclineRace(Room room, Member me) { if (room.Race is { Phase: RacePhase.Invite } race) race.Answered.Add(me); }

    /// <summary>A racer gives up: out before the start, "did not finish" after it; in the result phase it is "back now". The racer is told <c>back</c> at once.</summary>
    void LeaveRace(Room room, Member me)
    {
        if (room.Race is not { } race || race.Racers.Find(r => r.Member == me && !r.Away) is not { } racer) return;
        Out(race, racer);
        Say(me, new { t = "back" });
    }

    /// <summary>A page says it finished. The server counts the laps itself and tells the racer when it is through; a finish it has not counted is refused.</summary>
    void ClaimFinish(Room room, Member me)
    {
        if (room.Race?.Racers.Find(r => r.Member == me)?.Runner is not { Finished: true }) Refuse(me, RaceNotFinished);
    }

    void Enter(Race race, Member m) { race.Racers.Add(new Racer(m)); followed[m.Who.Session] = 0; }

    /// <summary>Out of the race: before the countdown the racer is simply not in it; from the countdown on its row stays and says "did not finish".</summary>
    void Out(Race race, Racer racer)
    {
        followed.TryRemove(racer.Session, out _);
        if (racer.Runner is null) { race.Racers.Remove(racer); return; }
        racer.Away = true;
        if (!racer.Runner.Finished) racer.Runner.Dnf = true;
    }

    /// <summary>Somebody came into a room with a race on (called from Joined): invited while the invitation runs, told "busy" afterwards.</summary>
    void RaceSeenBy(Room room, Member m)
    {
        if (room.Race is not { } race) return;
        if (race.Phase == RacePhase.Invite) Say(m, new { t = "race.invite", by = race.Starter.Who.Name, laps = race.Laps, ms = Ms(race.Since + InviteSeconds - Now) });
        else Say(m, new { t = "race.busy", n = race.Racers.Count });
    }

    /// <summary>A member's socket is gone (called from Left, the member is already out of the room).</summary>
    void RaceLeftBy(Room room, Member m, List<Action> after)
    {
        followed.TryRemove(m.Who.Session, out _);
        if (room.Race is not { } race) return;
        if (race.Racers.Find(r => r.Member == m) is { } racer) Out(race, racer);
        // the last one of the room went in the middle of a run: nobody is left to tell, but what was driven is still judged and kept
        if (room.Members.Count == 0 && race.Phase is RacePhase.Racing or RacePhase.Finishing && !race.Judging) Conclude(room, race, after);
    }

    // ---------- the clock

    /// <summary>Ten times a second: the poses that came since the last tick are judged, then every room's race takes its step.</summary>
    public void Tick()
    {
        var after = new List<Action>();
        lock (gate)
        {
            while (poses.TryDequeue(out var pose)) OnPose(pose);
            var now = Now;
            foreach (var room in rooms.Values) if (room.Race is { } race) Step(room, race, now, after);
        }
        foreach (var a in after) a();
    }

    void Step(Room room, Race race, double now, List<Action> after)
    {
        switch (race.Phase)
        {
            case RacePhase.Invite:
                // over after ten seconds, or a second after everybody in the room has answered (the starter has: it asked)
                if (now >= race.Since + InviteSeconds || now >= race.Since + AnsweredSeconds && room.Members.All(m => m == race.Starter || race.Answered.Contains(m))) ToGrid(room, race, now);
                break;
            case RacePhase.Grid:
                if (race.Racers.All(OnSlot) || now >= race.Since + GridSeconds) ToCountdown(room, race, now);
                break;
            case RacePhase.Countdown:
            {
                var left = CountSeconds - (now - race.Since);
                var n = (int)Math.Ceiling(left);
                if (n >= 1 && n < race.Count) { race.Count = n; Broadcast(race, new { t = "count", n }); }
                if (left <= 0) Go(room, race, now);
                break;
            }
            case RacePhase.Racing:
            case RacePhase.Finishing:
            {
                if (race.Judging) break;
                var run = race.Run!;
                if (now - race.LastProgress >= 1) { race.LastProgress = now; Progress(race, now); }
                if (race.Phase == RacePhase.Racing && run.FirstFinish is not null) race.Phase = RacePhase.Finishing;
                // over when everybody is through or out, 20 s after the first finish, or at the run's time limit (its laps at 8 m/s)
                if (run.AllDone || run.FirstFinish is { } first && now >= first + FinishSeconds || now >= run.Started!.Value + LimitSeconds(race.Laps)) Conclude(room, race, after);
                break;
            }
            case RacePhase.Result:
                if (now >= race.Since + ResultSeconds || race.Racers.All(r => r.Away)) { Broadcast(race, new { t = "back" }); End(room, race, now); }
                break;
        }
    }

    /// <summary>The time limit of a run, seconds after "go".</summary>
    public double LimitSeconds(int laps) => laps * track!.LoopLength / LimitSpeed;

    bool OnSlot(Racer r) { var g = track!.Grid[r.Slot]; return r.HasPose && double.Hypot(r.X - g.X, r.Z - g.Z) <= SlotMetres; }

    void ToGrid(Room room, Race race, double now)
    {
        if (race.Racers.Count == 0) { End(room, race, now); return; }   // everybody who was in has left
        race.Phase = RacePhase.Grid; race.Since = now;
        for (var i = 0; i < race.Racers.Count; i++) race.Racers[i].Slot = i;
        var names = race.Racers.Select(r => r.Member.Who.Name).ToArray();
        var ids = race.Racers.Select(r => (int)r.Session.Id).ToArray();
        foreach (var r in race.Racers) { var g = track!.Grid[r.Slot]; Say(r.Member, new { t = "grid", slot = r.Slot, x = g.X, z = g.Z, h = g.H, laps = race.Laps, racers = names, ids }); }
        foreach (var m in room.Members) if (race.Racers.All(r => r.Member != m)) Say(m, new { t = "race.busy", n = race.Racers.Count });
        Tell(room);
    }

    void ToCountdown(Room room, Race race, double now)
    {
        // whoever is not on its slot is out of the race and drives on in the lobby
        var late = race.Racers.Where(r => !OnSlot(r)).ToList();
        foreach (var r in late) { Out(race, r); Say(r.Member, new { t = "back", code = RaceOffGrid }); }
        if (race.Racers.Count == 0) { End(room, race, now); return; }
        race.Run = new RaceRun(track!, race.Laps);
        foreach (var r in race.Racers)
        {
            var s = r.Session;
            r.Runner = new Runner(r.Member.Who.Person, r.Member.Who.Name, s.Car, s.Hue, tops[Math.Clamp(s.Car, 0, tops.Length - 1)]) { Slot = r.Slot, Guest = r.Member.Who.Guest };
            race.Run.Runners.Add(r.Runner);
        }
        race.Phase = RacePhase.Countdown; race.Since = now; race.Count = (int)CountSeconds;
        Broadcast(race, new { t = "count", n = race.Count });
        if (late.Count > 0) Tell(room);
    }

    void Go(Room room, Race race, double now)
    {
        // the start check: a racer that left its slot or rolls when the countdown ends drives an unclean run (shown, never stored)
        foreach (var r in race.Racers) if (!OnSlot(r) || r.Speed > StartSpeed) r.Unclean = true;
        race.Run!.Start(now);
        race.Phase = RacePhase.Racing; race.Since = now; race.LastProgress = now;
        Broadcast(race, new { t = "go" });
        Tell(room);
    }

    /// <summary>An accepted pose of a racer, with the relay's receive time: the place for the grid and the start check, and in the run the gates and the score.</summary>
    void OnPose(PoseSample p)
    {
        if (!where.TryGetValue(p.Session, out var at) || !rooms.TryGetValue(at, out var room) || room.Race is not { } race) return;
        if (race.Racers.Find(r => r.Session == p.Session) is not { Away: false } racer) return;
        var dt = p.Seconds - racer.T;
        if (race.Phase is RacePhase.Racing or RacePhase.Finishing && !race.Judging && racer.Runner is { Finished: false, Dnf: false } runner)
        {
            var run = race.Run!;
            if (racer.HasPose && dt > 0 && p.Seconds >= run.Started)
            {
                // the score: only what the judge believes of the pose (never a claimed number alone), a gap between two poses counts a quarter second at most
                var judged = PoseJudge.Judge(racer.X, racer.Z, p.X, p.Z, p.Heading, p.Vf, p.Beta, p.Flags, dt, runner.Top);
                racer.Score.Step(judged, Math.Min(dt, 0.25));
            }
            foreach (var ev in run.Pose(runner, p.X, p.Z, p.Vf, p.Beta, p.Flags, p.Seconds))
            {
                var pos = run.Order().IndexOf(runner) + 1;
                if (ev.Kind == "lap") Say(racer.Member, new { t = "lap", lap = ev.Lap, of = race.Laps, ms = (int)ev.Ms, pos });
                else Say(racer.Member, new { t = "finish", pos, ms = (int)ev.Ms });
            }
        }
        // how fast the car is, for the start check: what it says, and in the countdown also what it moved between two poses (a rolling start that claims to stand)
        var moved = race.Phase == RacePhase.Countdown && racer.HasPose && racer.T >= race.Since && dt > 0 ? double.Hypot(p.X - racer.X, p.Z - racer.Z) / Math.Max(dt, 0.05) : 0;
        racer.Speed = Math.Max(Math.Abs(p.Vf), moved);
        racer.X = p.X; racer.Z = p.Z; racer.T = p.Seconds; racer.HasPose = true;
    }

    void Progress(Race race, double now)
    {
        var order = race.Run!.Order();
        foreach (var r in race.Racers)
            if (!r.Away && r.Runner is { } runner)
                Say(r.Member, new { t = "prog", pos = order.IndexOf(runner) + 1, of = order.Count, lap = Math.Min(runner.LapsDone + 1, race.Laps), laps = race.Laps, ms = Ms(now - race.Run.Started!.Value), drift = (int)r.Score.Score });
    }

    sealed record Row(Racer Racer, Runner Runner, int Score, bool Clean);

    /// <summary>The run is over: whoever is not through did not finish, the order stands. The result is stored outside the lock and then sent.</summary>
    void Conclude(Room room, Race race, List<Action> after)
    {
        race.Judging = true;
        foreach (var r in race.Run!.Runners) if (!r.Finished) r.Dnf = true;
        var racers = race.Racers.ToDictionary(r => r.Runner!);
        var rows = race.Run.Order().Select(r => new Row(racers[r], r, (int)racers[r].Score.Score, r.CleanLaps && !racers[r].Unclean)).ToList();
        after.Add(() => _ = JudgeAsync(room, race, rows));
    }

    async Task JudgeAsync(Room room, Race race, List<Row> rows)
    {
        // What the server judged is kept as a checked result, and pays its driver once: a finished, clean run of the track's own laps, of a person or a
        // games account. A guest, a visitor without an account, an unclean run and a short race are shown in the result, never stored and never paid.
        var best = new Dictionary<Row, (bool Time, bool Score)>();
        var id = Guid.NewGuid().ToString("N");   // this race, for the payout: every driver's line carries it, so one race pays a driver once
        foreach (var row in rows)
        {
            var r = row.Runner;
            if (results is null || !r.Finished || !row.Clean || r.Guest || race.Laps != track!.Laps) continue;
            try
            {
                var judged = await results.RecordCheckedAsync(r.Person, PassResultEndpoints.Map, race.Laps, (int)Math.Round(r.FinishMs!.Value), row.Score, r.Car);
                best[row] = (judged.NewTime, judged.NewScore);
                if (pay is not null) await pay(r.Person, id, row.Score, rows.IndexOf(row) + 1);
            }
            catch (Exception) { /* a database problem must not keep the result from the racers */ }
        }
        lock (gate)
        {
            Broadcast(race, new
            {
                t = "result", laps = race.Laps,
                rows = rows.Select((row, i) => new
                {
                    pos = i + 1, name = row.Runner.Name, car = row.Runner.Car,
                    ms = row.Runner.FinishMs is { } f ? (int?)(int)Math.Round(f) : null,
                    bestLap = row.Runner.BestLap is { } b ? (int?)(int)Math.Round(b) : null,
                    drift = row.Score,
                    points = Math.Round((row.Runner.Finished && i < PositionPoints.Length ? PositionPoints[i] : 0) + row.Score / 100.0, 1),
                    dnf = row.Runner.Dnf, clean = row.Clean,
                    newLap = false,   // the best lap is a row of the boards: slice 5b
                    newRace = best.TryGetValue(row, out var n) && n.Time, newDrift = best.TryGetValue(row, out var d) && d.Score,
                }).ToArray(),
            });
            race.Phase = RacePhase.Result; race.Since = Now; race.Judging = false;
            Tell(room);
        }
    }

    /// <summary>The race is over (or nobody came): the room is free again and rests before the next invitation, also after a race that never started (no invitation spam).</summary>
    void End(Room room, Race race, double now)
    {
        foreach (var r in race.Racers) followed.TryRemove(r.Session, out _);
        room.Race = null; room.RestUntil = now + RestSeconds;
        Tell(room);
    }

    // ---------- messages

    /// <summary>The race as the room's message carries it: null when none is on; else its phase, its laps, the relay ids of the racers and a time (left of the invitation or of the result, driven since "go").</summary>
    object? RaceOf(Room room)
    {
        if (room.Race is not { } r) return null;
        var now = Now;
        var (phase, seconds) = r.Phase switch
        {
            RacePhase.Invite => ("invite", r.Since + InviteSeconds - now),
            RacePhase.Grid or RacePhase.Countdown => ("grid", 0),
            RacePhase.Racing or RacePhase.Finishing => ("racing", now - r.Run!.Started!.Value),
            _ => ("result", r.Since + ResultSeconds - now),
        };
        return new { phase, laps = r.Laps, ids = r.Racers.Where(x => !x.Away).Select(x => (int)x.Session.Id).ToArray(), ms = Ms(seconds) };
    }

    static int Ms(double seconds) => (int)Math.Max(0, seconds * 1000);
    static void Say(Member m, object message) => Send(m.Who.Session, JsonSerializer.Serialize(message));
    static void Refuse(Member m, string code) => Say(m, new { t = "race.refused", code });
    static void Broadcast(Race race, object message)
    {
        var text = JsonSerializer.Serialize(message);
        foreach (var r in race.Racers) if (!r.Away) Send(r.Session, text);
    }
}
