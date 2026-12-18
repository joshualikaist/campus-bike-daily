"""Steady-state e-bike simulation on synthetic roads. No device connection."""

from math import hypot


def wheel_watts(speed, grade, mass=95.0):
    """Speed in m/s, grade as rise/run, mass in kg."""
    resistance = mass * 9.81 * (grade + 0.008) / hypot(1, grade)
    return (resistance + 0.33 * speed**2) * speed


def simulate(grade, motor_limit, length=200.0, pedal_limit=120.0):
    """Return km/h, seconds, motor wheel watts and battery Wh for one road."""
    if length <= 0 or pedal_limit <= 0 or motor_limit < 0:
        raise ValueError("Invalid road length or power budget")
    human = 0.95 * pedal_limit
    low, high = 0.0, 18 / 3.6
    for _ in range(60):
        mid = (low + high) / 2
        if wheel_watts(mid, grade) <= human + motor_limit:
            low = mid
        else:
            high = mid
    seconds = length / low
    motor = min(motor_limit, max(0.0, wheel_watts(low, grade) - human))
    return low * 3.6, seconds, motor, motor * seconds / (0.80 * 3600)


if __name__ == "__main__":
    print("Synthetic 200 m | grade | km/h | seconds | motor W | battery Wh")
    for slope in (0, 0.02, 0.05, -0.05):
        for mode, limit in (("off", 0), ("all", 150), ("hill", 150 if slope >= 0.04 else 0)):
            speed, time, power, energy = simulate(slope, limit)
            print(f"{mode:>15} | {slope:5.0%} | {speed:5.2f} | {time:7.2f} | {power:7.2f} | {energy:10.3f}")
