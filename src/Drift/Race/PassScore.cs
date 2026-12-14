namespace Drift.Race;

/// <summary>
/// The drift score of the Sakura pass on the server: the same formula as the page's game/sakura/score.js (a test reads the same vectors file as the
/// page's test, tests/vectors/pass-score.json). A car drifts while its slip angle is between <see cref="MinSlip"/> and <see cref="MaxSlip"/> (more is a
/// spin), it is faster than <see cref="MinSpeed"/>, rolls forward faster than <see cref="MinForward"/> and is in no impact. While it drifts the chain
/// grows with time x angle and lifts the combo (to <see cref="MaxCombo"/>); <see cref="GraceSeconds"/> without drifting, or any hit, end the chain.
/// The order of the multiplications is the page's, so the numbers are the page's. The server feeds it only judged poses (<see cref="PoseJudge"/>),
/// 15 a second, so its total can differ a little from the live number of the page, which steps 180 times a second.
/// </summary>
public sealed class PassScore
{
    public const double MinSlip = 0.188, MaxSlip = 1.36, MinSpeed = 7, MinForward = 3, MinSkid = 2.3, GraceSeconds = 1.36, ChainGain = 0.94, MaxCombo = 5, Rate = 27;

    public double Score { get; private set; }
    public double Chain { get; private set; }
    public double Combo { get; private set; } = 1;
    public double Grace { get; private set; }

    /// <summary>A hit (a barrier, another car) or "back on track": the chain ends at once, the score stays.</summary>
    public void Hit() { Chain = 0; Combo = 1; Grace = 0; }

    /// <param name="slip">slip angle, rad (the sign does not matter)</param>
    /// <param name="speed">m/s</param>
    /// <param name="forward">speed along the car's nose, m/s (negative rolling backwards)</param>
    /// <param name="impact">seconds left of an impact, 0 = none</param>
    /// <param name="skidding">how hard the rear slides, the page's own number; it is not on the wire, so the server leaves it out: it scores the judged slip instead</param>
    /// <returns>true while the car drifts</returns>
    public bool Step(double slip, double speed, double forward, double impact, double dt, double skidding = double.PositiveInfinity)
    {
        var angle = Math.Abs(slip);
        var drifting = angle > MinSlip && angle < MaxSlip && speed > MinSpeed && forward > MinForward && impact <= 0 && skidding > MinSkid;
        if (drifting)
        {
            Chain += dt * angle;
            Grace = GraceSeconds;
            Combo = Math.Min(MaxCombo, 1 + Chain * ChainGain);
            Score += dt * speed * angle * Combo * Rate;
        }
        else
        {
            Grace = Math.Max(0, Grace - dt);
            if (Grace == 0) { Chain = 0; Combo = 1; }
        }
        return drifting;
    }

    /// <summary>One judged pose, <paramref name="dt"/> seconds after the one before: a pose in an impact ends the chain and scores nothing.</summary>
    public bool Step(JudgedPose pose, double dt)
    {
        if (pose.Hit) Hit();
        return Step(pose.Slip, pose.Speed, pose.Forward, pose.Hit ? 1 : 0, dt);
    }
}
