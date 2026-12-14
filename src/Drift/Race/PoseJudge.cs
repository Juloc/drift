namespace Drift.Race;

/// <summary>What the server believes of a pose: the speed (m/s), the slip angle (rad, never negative), the speed along the nose (m/s, negative rolling backwards), and whether the car is in an impact.</summary>
public readonly record struct JudgedPose(double Speed, double Slip, double Forward, bool Hit);

/// <summary>
/// The one judgement of a pose of the Sakura pass. The page says how fast the car is and at what angle it slides; the server believes neither beyond
/// what the car really did between two accepted poses, so nothing is ever scored on a claimed number alone (the reviews' findings H2 and M1 of the
/// races). Speed: the smallest of the claimed speed, the way between the two poses over their time x 1.25 + 1, and 1.15 x the car's top speed + 2.
/// Slip: the smaller of the claimed angle (at most 1.36 rad) and the angle between the nose and the direction really travelled + 0.15 rad; a car
/// that did not move has no direction, so its slip is 0. Forward: the smaller of the claimed forward speed and the judged speed along the nose.
/// Everything the pass scores goes through here.
/// </summary>
public static class PoseJudge
{
    public const double MaxSlip = PassScore.MaxSlip, SlipSlack = 0.15, WayFactor = 1.25, WaySlack = 1, TopFactor = 1.15, TopSlack = 2;
    /// <summary>Under this way between two poses (m) the car counts as standing: the wire's rounding alone can move it a little.</summary>
    public const double MinWay = 0.05;
    /// <summary>The flag of a pose that says the car is in an impact.</summary>
    public const byte ImpactFlag = 4;

    /// <param name="lastX">the accepted pose before this one, m</param>
    /// <param name="heading">the wire's heading of this pose: the nose points along (sin h, cos h)</param>
    /// <param name="vf">claimed speed along the nose, m/s</param>
    /// <param name="beta">claimed slip angle, rad</param>
    /// <param name="seconds">time between the two poses on the relay's clock</param>
    /// <param name="top">the car's top speed, m/s</param>
    public static JudgedPose Judge(double lastX, double lastZ, double x, double z, double heading, double vf, double beta, byte flags, double seconds, double top)
    {
        var hit = (flags & ImpactFlag) != 0;
        if (!(seconds > 0)) return new JudgedPose(0, 0, 0, hit);
        double dx = x - lastX, dz = z - lastZ, way = double.Hypot(dx, dz);
        var claimedSlip = Math.Min(Math.Abs(beta), MaxSlip);
        var claimedSpeed = Math.Abs(vf) / Math.Max(0.3, Math.Cos(claimedSlip));
        var speed = Math.Min(Math.Min(claimedSpeed, way / seconds * WayFactor + WaySlack), TopFactor * top + TopSlack);
        if (way < MinWay) return new JudgedPose(speed, 0, 0, hit);
        var travelled = Math.Abs(Math.IEEERemainder(Math.Atan2(dx, dz) - heading, 2 * Math.PI));   // the angle between the nose and the way really driven, 0 to pi
        var slip = Math.Min(claimedSlip, travelled + SlipSlack);
        return new JudgedPose(speed, slip, Math.Min(vf, speed * Math.Cos(travelled)), hit);
    }
}
