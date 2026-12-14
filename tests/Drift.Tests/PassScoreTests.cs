using System.Text.Json;
using Drift.Race;

namespace Drift.Tests;

/// <summary>The score of the Sakura pass on the server (PassScore) and the one judgement of a pose it is fed from (PoseJudge).</summary>
public class PassScoreTests
{
    const double Dt = 1.0 / 15, Top = 60;

    /// <summary>A car driven for some seconds at one speed and one real slip angle, as the relay hands its poses on; the claim can differ from the truth.</summary>
    static void Drive(PassScore score, ref (double X, double Z) at, double seconds, double speed, double realSlip, double claimedVf, double claimedBeta, byte flags = 0, double heading = 0.7)
    {
        for (var i = 0; i < (int)Math.Round(seconds / Dt); i++)
        {
            var next = (X: at.X + Math.Sin(heading + realSlip) * speed * Dt, Z: at.Z + Math.Cos(heading + realSlip) * speed * Dt);
            score.Step(PoseJudge.Judge(at.X, at.Z, next.X, next.Z, heading, claimedVf, claimedBeta, flags, Dt, Top), Dt);
            at = next;
        }
    }

    [Fact]
    public void The_server_gives_the_numbers_of_the_pages_score_for_the_shared_vectors()
    {
        using var doc = JsonDocument.Parse(File.ReadAllText(Path.Combine(Repo.Root, "tests", "vectors", "pass-score.json")));
        Assert.Equal(new[] { "slip", "v", "forward", "impact", "skidding", "hit" }, doc.RootElement.GetProperty("fields").EnumerateArray().Select(f => f.GetString()!));
        var cases = 0;
        foreach (var c in doc.RootElement.GetProperty("cases").EnumerateObject())
        {
            cases++;
            var dt = c.Value.GetProperty("dt").GetDouble();
            var trace = c.Value.GetProperty("trace").EnumerateArray().ToDictionary(t => t.GetProperty("step").GetInt32());
            var sc = new PassScore();
            var i = 0;
            foreach (var s in c.Value.GetProperty("steps").EnumerateArray())
            {
                if (s[5].GetDouble() != 0) sc.Hit();
                sc.Step(s[0].GetDouble(), s[1].GetDouble(), s[2].GetDouble(), s[3].GetDouble(), dt, s[4].GetDouble());
                if (trace.TryGetValue(i, out var t))
                {
                    // the same doubles in the same order: the numbers are the page's to the last bit
                    Assert.True(sc.Score == t.GetProperty("score").GetDouble(), $"{c.Name} score at {i}: {sc.Score:R} vs {t.GetProperty("score").GetDouble():R}");
                    Assert.True(sc.Chain == t.GetProperty("chain").GetDouble(), $"{c.Name} chain at {i}");
                    Assert.True(sc.Combo == t.GetProperty("combo").GetDouble(), $"{c.Name} combo at {i}");
                    Assert.True(sc.Grace == t.GetProperty("grace").GetDouble(), $"{c.Name} grace at {i}");
                }
                i++;
            }
            Assert.True(sc.Score == c.Value.GetProperty("score").GetDouble(), c.Name);
        }
        Assert.True(cases >= 6);
    }

    [Fact]
    public void A_standing_car_claiming_37_ms_and_1_3_rad_scores_nothing()
    {
        var score = new PassScore();
        var at = (X: 10.0, Z: -4.0);
        Drive(score, ref at, 20, 0, 0, 37 * Math.Cos(1.3), 1.3, flags: 2);
        Assert.Equal(0, score.Score);
        Assert.Equal(1, score.Combo);
        var j = PoseJudge.Judge(10, -4, 10, -4, 0.7, 37 * Math.Cos(1.3), 1.3, 2, Dt, Top);
        Assert.Equal(new JudgedPose(1, 0, 0, false), j);
        // the wire's rounding can move a standing car by a centimetre: that is no direction and no speed either
        j = PoseJudge.Judge(10, -4, 10.01, -4.01, 0.7, 37 * Math.Cos(1.3), 1.3, 2, Dt, Top);
        Assert.True(j.Speed < 2 && j.Slip == 0 && j.Forward == 0);
        // two poses with no time between them are no movement
        Assert.Equal(new JudgedPose(0, 0, 0, false), PoseJudge.Judge(0, 0, 30, 0, 0, 37, 1.3, 0, 0, Top));
    }

    [Fact]
    public void An_honest_drift_is_judged_as_claimed_and_scores_what_the_formula_says()
    {
        // 20 m/s at 0.5 rad to either side: what the page claims is what the car did
        foreach (var slip in new[] { 0.5, -0.5 })
        {
            var j = PoseJudge.Judge(0, 0, Math.Sin(0.7 + slip) * 20 * Dt, Math.Cos(0.7 + slip) * 20 * Dt, 0.7, 20 * Math.Cos(0.5), slip, 2, Dt, Top);
            Assert.Equal(20, j.Speed, 9);
            Assert.Equal(0.5, j.Slip, 9);
            Assert.Equal(20 * Math.Cos(0.5), j.Forward, 9);
            Assert.False(j.Hit);
        }
        var score = new PassScore();
        var at = (X: 0.0, Z: 0.0);
        Drive(score, ref at, 3, 20, 0.5, 20 * Math.Cos(0.5), 0.5);
        var own = new PassScore();
        for (var i = 0; i < 45; i++) own.Step(0.5, 20, 20 * Math.Cos(0.5), 0, Dt);
        Assert.True(own.Score > 1000);
        Assert.Equal(own.Score, score.Score, 6);
        Assert.Equal(own.Combo, score.Combo, 9);
    }

    [Fact]
    public void A_claim_beyond_what_the_car_did_is_cut_down()
    {
        // driving straight at 30 m/s and claiming a slide of 1.3 rad: the judged angle is the slack alone, under the drift threshold
        var score = new PassScore();
        var at = (X: 0.0, Z: 0.0);
        Drive(score, ref at, 10, 30, 0, 30 * Math.Cos(1.3), 1.3, flags: 2);
        Assert.Equal(0, score.Score);
        Assert.True(PoseJudge.SlipSlack < PassScore.MinSlip);
        // sliding at 0.3 rad and claiming 1.2: the angle is 0.3 plus the slack
        var j = PoseJudge.Judge(0, 0, Math.Sin(0.3) * 20 * Dt, Math.Cos(0.3) * 20 * Dt, 0, 20, 1.2, 0, Dt, Top);
        Assert.Equal(0.45, j.Slip, 9);
        // moving at 10 m/s and claiming 50: the way driven x 1.25 + 1
        j = PoseJudge.Judge(0, 0, 0, 10 * Dt, 0, 50, 0, 0, Dt, Top);
        Assert.Equal(13.5, j.Speed, 9);
        // never faster than 1.15 x the car's top speed + 2, whatever the way says
        j = PoseJudge.Judge(0, 0, 0, 80 * Dt, 0, 90, 0, 0, Dt, 30);
        Assert.Equal(36.5, j.Speed, 9);
        // a claimed angle over 1.36 rad is a spin, and a spin scores nothing
        j = PoseJudge.Judge(0, 0, Math.Sin(1.5) * 20 * Dt, Math.Cos(1.5) * 20 * Dt, 0, 5, 1.5, 0, Dt, Top);
        Assert.Equal(PassScore.MaxSlip, j.Slip);
        Assert.False(new PassScore().Step(j, Dt));
        // rolling backwards while claiming a slide forwards: the speed along the nose is the real one
        score = new PassScore();
        Drive(score, ref at, 5, 20, Math.PI - 0.5, 20 * Math.Cos(0.5), 0.5);
        Assert.Equal(0, score.Score);
    }

    [Fact]
    public void A_hit_ends_the_chain()
    {
        var score = new PassScore();
        var at = (X: 0.0, Z: 0.0);
        Drive(score, ref at, 3, 20, 0.5, 20 * Math.Cos(0.5), 0.5);
        var before = score.Score;
        Assert.True(score.Chain > 1.4 && score.Combo > 2.3 && before > 0);
        // one pose with the impact flag: the chain is gone at once, the points stay, and the pose itself scores nothing
        Drive(score, ref at, Dt, 20, 0.5, 20 * Math.Cos(0.5), 0.5, flags: PoseJudge.ImpactFlag);
        Assert.Equal((before, 0d, 1d, 0d), (score.Score, score.Chain, score.Combo, score.Grace));
        // the next slide starts a new chain
        Drive(score, ref at, Dt, 20, 0.5, 20 * Math.Cos(0.5), 0.5);
        Assert.True(score.Score > before && score.Combo < 1.1);
        // without a hit the chain lives 1.36 s: 20 poses straight keep it, the 21st ends it
        score = new PassScore();
        Drive(score, ref at, 3, 20, 0.5, 20 * Math.Cos(0.5), 0.5);
        Drive(score, ref at, 20 * Dt, 20, 0, 20, 0);
        Assert.True(score.Chain > 0 && score.Combo > 1);
        Drive(score, ref at, Dt, 20, 0, 20, 0);
        Assert.Equal((0d, 1d), (score.Chain, score.Combo));
    }
}
