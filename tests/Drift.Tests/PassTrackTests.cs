using System.Text.Json;
using Drift.Play;
using Drift.Race;

namespace Drift.Tests;

/// <summary>The track file of the Sakura pass (game/sakura/track.json, written from the page's road) as the server reads it.</summary>
public class PassTrackTests
{
    static readonly RaceTrack Track = PassTrack.Load();

    /// <summary>The centre line of the file: its first point lies just after the start line, its last just before it.</summary>
    static List<(double X, double Z)> Centre()
    {
        using var doc = JsonDocument.Parse(File.ReadAllText(Path.Combine(Repo.Root, "game", "sakura", "track.json")));
        return [.. doc.RootElement.GetProperty("centre").EnumerateArray().Select(p => (p[0].GetDouble(), p[1].GetDouble()))];
    }

    [Fact]
    public void The_file_is_map_20_with_eight_gates_and_eight_slots()
    {
        Assert.Equal(20, Track.MapId);
        Assert.Equal(8, Track.Gates.Count);
        Assert.Equal(8, Track.Grid.Count);
        Assert.Equal(3, Track.Laps);
        Assert.False(Track.Open);
        Assert.InRange(Track.LoopLength, 2000, 3000);
        // the centre line is as long as the loop says (a polygon of 256 points is a little shorter than the curve)
        var c = Centre();
        var len = c.Select((p, i) => double.Hypot(c[(i + 1) % c.Count].X - p.X, c[(i + 1) % c.Count].Z - p.Z)).Sum();
        Assert.InRange(len, Track.LoopLength - 15, Track.LoopLength + 1);
        // the pass's relay box holds the whole track
        Assert.True(Track.HalfX <= PassEndpoint.Options.HalfX && Track.HalfZ <= PassEndpoint.Options.HalfZ);
    }

    [Fact]
    public void Every_grid_slot_lies_inside_the_spawn_radius_and_behind_the_line()
    {
        var line = Track.Gates[0];
        foreach (var s in Track.Grid)
        {
            // 3 m is how far from its slot a racer may stand at the start check
            Assert.True(double.Hypot(s.X - PassEndpoint.SpawnX, s.Z - PassEndpoint.SpawnZ) < PassEndpoint.SpawnRadius - 3, $"slot {s.X}, {s.Z}");
            Assert.True((s.X - line.Cx) * line.Dx + (s.Z - line.Cz) * line.Dz < 0, "behind the start line");
            Assert.True(Math.Sin(s.H) * line.Dx + Math.Cos(s.H) * line.Dz > 0.9, "facing along the road");
        }
        // no two slots on one place
        Assert.All(Track.Grid.SelectMany((a, i) => Track.Grid.Skip(i + 1).Select(b => double.Hypot(a.X - b.X, a.Z - b.Z))), d => Assert.True(d > 2.5));
    }

    [Fact]
    public void A_driven_loop_of_the_centre_line_counts_one_lap()
    {
        var c = Centre();
        // from the last slot over the line, round the loop and over the line again
        var way = new List<(double X, double Z)> { (Track.Grid[7].X, Track.Grid[7].Z) };
        way.AddRange(c); way.Add(c[0]); way.Add(c[1]);
        const double speed = 30, step = 2;                       // 30 m/s, a pose every 2 m (15 a second)
        var run = new RaceRun(Track, 1);
        var r = new Runner(Guid.NewGuid(), "A", 0, 0, 60);
        run.Runners.Add(r);
        run.Start(0);
        var events = new List<RaceEvent>();
        var poses = RaceTrackTests.Sample(way, step);
        for (var i = 0; i < poses.Count; i++)
        {
            events.AddRange(run.Pose(r, poses[i].X, poses[i].Z, speed, 0, 0, i * step / speed));
            if (i == poses.Count / 2) { Assert.Equal(0, r.LapsDone); Assert.InRange(r.GatesPassed, 3, 5); }   // half way round: no lap yet, half the gates
        }
        Assert.Equal(1, r.LapsDone);
        Assert.Equal(8, r.GatesPassed);
        Assert.True(r.CleanLaps);
        Assert.True(r.Finished);
        Assert.Equal(["lap", "finish"], events.Select(e => e.Kind));
        // the lap time is the way driven: the grid to the line and one loop, at 30 m/s
        Assert.InRange(r.FinishMs!.Value / 1000, Track.LoopLength / speed, (Track.LoopLength + 30) / speed);
    }

    [Fact]
    public void A_loop_driven_the_wrong_way_counts_nothing()
    {
        var c = Centre();
        var way = new List<(double X, double Z)> { c[2] };
        way.AddRange(Enumerable.Reverse(c)); way.Add(c[^1]);
        var run = new RaceRun(Track, 1);
        var r = new Runner(Guid.NewGuid(), "A", 0, 0, 60);
        run.Runners.Add(r);
        run.Start(0);
        var poses = RaceTrackTests.Sample(way, 2);
        for (var i = 0; i < poses.Count; i++) run.Pose(r, poses[i].X, poses[i].Z, 30, 0, 0, i * 2 / 30.0);
        Assert.Equal(0, r.LapsDone);
        Assert.Equal(0, r.GatesPassed);
    }
}
