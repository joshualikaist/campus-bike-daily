"""SI units internally. Longitudinal dynamics, no drivetrain hardware interface."""
from math import hypot, sin, cos, radians, sqrt, isfinite
from math import exp, tanh, atan2, dist, ceil
import json
from pathlib import Path

MODEL = json.loads(Path(__file__).with_name("model.json").read_text(encoding="utf8"))


def predict(features):
    z = [(a-b)/c for a,b,c in zip(features,MODEL["mean"],MODEL["std"])]
    logit = MODEL["intercept"]
    for weights,bias,out in zip(MODEL["weights"],MODEL["bias"],MODEL["output"]):
        logit += out*tanh(bias+sum(w*x for w,x in zip(weights,z)))
    return 1/(1+exp(-logit))


DEFAULT = dict(height=175, inseam=81, torso=59, arm=61, weight=73,
               bike=22, watts=120, motor=250, torque=45, max_kmh=25, battery=360, charge=80,
               posture=52, threshold=4, saddle=0, wind=0, direction=0, temp=20, rain=0, slick=0)
LIMITS = dict(height=(140,210), inseam=(60,105), torso=(40,80), arm=(40,85),
              weight=(35,150),bike=(12,45),watts=(40,300),motor=(0,350),torque=(5,90),max_kmh=(12,25),
              battery=(100,900),charge=(0,100),posture=(35,75),
              threshold=(1,10),saddle=(-30,30),wind=(0,60),direction=(0,360),temp=(-60,60),rain=(0,300),slick=(0,1))


def validate(values):
    p = {k: float(values.get(k, v)) for k, v in DEFAULT.items()}
    for k, (low, high) in LIMITS.items():
        if not isfinite(p[k]) or not low <= p[k] <= high:
            raise ValueError(k)
    if not 0.36 <= p["inseam"]/p["height"] <= 0.57:
        raise ValueError("키와 인심 비율을 확인하세요")
    if "torso" not in values: p["torso"] = .337*p["height"]
    if "arm" not in values: p["arm"] = .349*p["height"]
    return p


def fit(p):
    # Side-view sketch in mm relative to the bottom bracket.
    h = 8.83 * p["inseam"] + p["saddle"]
    a = radians(p["posture"])
    sx, sy = -h*sin(radians(17)), h*cos(radians(17))
    shoulder = [sx+10*p["torso"]*cos(a), sy+10*p["torso"]*sin(a)]
    # Assumed shoulder to grip distance, light elbow bend.
    reach = 9.4*p["arm"]
    drop = min(0.84*reach, max(0.55*reach,shoulder[1]-sy-20))
    hand = [shoulder[0]+sqrt(reach**2-drop**2), shoulder[1]-drop]
    return dict(height=h, seat=[sx, sy], shoulder=shoulder, hand=hand,
                crank=165 if p["inseam"]<78 else 170 if p["inseam"]<86 else 175,
                span=hand[0]-sx, rise=hand[1]-sy)


def surface(p):
    top, lateral, braking = ((3.,.58,.8) if p["slick"] else
                             (4.,1.05,1.35) if p["rain"] else (25/3.6,1.9,2.15))
    return min(top,p["max_kmh"]/3.6),lateral,braking


def bend_limits(points,p,kinds,vertices=False):
    top,lateral,braking=surface(p)
    caps=[top]*len(points)
    for i,(a,b,c) in enumerate(zip(points,points[1:],points[2:]),1):
        x,y=b[0]-a[0],b[1]-a[1]
        u,v=c[0]-b[0],c[1]-b[1]
        angle=atan2(abs(x*v-y*u),x*u+y*v)
        if angle>.025:
            caps[i]=min(top,sqrt(lateral*5/angle))
    if kinds:
        for i,kind in enumerate(kinds):
            if kind in ("walk","crossing"):
                caps[i]=caps[i+1]=4/3.6
    if vertices:
        caps[0]=caps[-1]=0.
    lengths=[dist(a,b) for a,b in zip(points,points[1:])]
    # Integrate v² = v0² + 2 a s back from bends, then bound the exit acceleration.
    for i in reversed(range(len(lengths))):
        caps[i]=min(caps[i],sqrt(caps[i+1]**2+2*braking*lengths[i]))
    if vertices:
        return caps
    for i,d in enumerate(lengths):
        caps[i+1]=min(caps[i+1],sqrt(caps[i]**2+2*min(1,braking)*d))
    return [min(top,(caps[i]+caps[i+1])/2) for i in range(len(lengths))]


def equilibrium(force, aero, wind, human, assist, max_speed):
    def power(v):
        relative=v+wind
        return v*(force+aero*relative*abs(relative))
    lo, hi = 0., max_speed
    for _ in range(36):
        v = (lo+hi)/2
        if power(v) <= human*.95+assist:
            lo = v
        else:
            hi = v
    required = max(0, power(lo))
    motor = min(assist, max(0, required-human*.95))
    return lo, (required-motor)/.95, motor


def gearing(v, pedaling):
    if not pedaling:
        return "COAST", 0
    choices = [(abs(rpm-70),f"{front}/{rear}",rpm)
               for front in (28,38,48) for rear in (14,16,18,20,22,24,28)
               if not (front==28 and rear<18 or front==48 and rear>22)
               for rpm in [v*60*rear/(2.168*front)]]
    _, gear, rpm = min(choices)
    return gear, rpm


def estimate(points, p, policy, kinds=None, *, battery=None, active=False):
    mass = p["weight"] + p["bike"]
    cda = .55*(p["height"]/175)**2 * (.70+.38*sin(radians(p["posture"])))
    initial = remaining = p["battery"]*p["charge"]/100 if battery is None else battery
    distance = elapsed = ascent = work = 0.
    wet = int(p["rain"]>0)
    aero = .6*cda*293.15/(273.15+p["temp"])
    angle = radians(p["direction"])
    limits=bend_limits(points,p,kinds)
    walk = 0.
    rows = []
    for i, (a,b) in enumerate(zip(points,points[1:])):
        dz = b[2]-a[2]
        horizontal = hypot(b[0]-a[0], b[1]-a[1])
        grade = dz/horizontal
        length = hypot(horizontal,dz)
        wind = p["wind"]*((b[0]-a[0])*sin(angle)+(b[1]-a[1])*cos(angle))/horizontal
        force = mass*9.81*(grade+.008+.004*wet)/hypot(1,grade)
        ascent += max(0,dz)
        kind=kinds[i] if kinds else "ride"
        if kind in ("walk","crossing"):
            # Simulate pushing the bike. No pedal power or battery drain.
            v=4/3.6
            rows.append(dict(i=i,f=0,t=elapsed,d=distance,grade=grade*100,
                             speed=4,motor=0,human=0,wind=wind,limit=0,
                             gear="횡단 · 하차" if kind=="crossing" else "끌고 이동",rpm=0,wh=remaining))
            elapsed+=length/v
            distance+=length
            walk+=length
            active=False
            continue
        active = grade >= p["threshold"]/100 or (active and grade > p["threshold"]*.005)
        enabled = (policy=="ALL" and grade>=0) or (policy=="HILL" and active)
        offset = 0.
        while length-offset > 1e-8:
            cap = p["motor"] if enabled and remaining>1e-9 else 0
            if policy=="ANN" and grade>=0 and remaining>1e-9 and p["motor"]>0:
                fraction=predict([force/100,wind/8,wet,remaining/p["battery"],
                                  aero/.5,p["watts"]*.95/200,p["motor"]/200])
                cap=p["motor"]*fraction if fraction>.01 else 0
            v,human,motor = equilibrium(force,aero,wind,p["watts"],cap,limits[i])
            dt = (length-offset)/v
            if motor > 0:
                dt = min(dt, remaining*2880/motor)
            gear, rpm = gearing(v,human>0)
            rows.append(dict(i=i,f=offset/length,t=elapsed, d=distance,
                             grade=grade*100, speed=v*3.6, motor=motor, human=human,
                             bend_limit=limits[i]*3.6,wind=wind,limit=cap,gear=gear,rpm=rpm,wh=remaining))
            remaining = max(0,remaining-motor*dt/2880)
            work += human*dt
            elapsed += dt
            distance += dt*v
            offset += dt*v
    return dict(rows=rows,walk=walk,active=active,remaining=remaining,time=elapsed,distance=distance,ascent=ascent,
                energy=initial-remaining,work=work/1000,cda=cda)


# Effective wheel model: power is measured after the motor controller.
RADIUS = 2.168/(2*3.141592653589793)
WALK_SPEED = 4/3.6


def motor_force(v, available, torque):
    """Torque plateau, constant power and a linear falloff to 250 wheel rpm."""
    rpm=v*60/2.168
    return min(available/max(v,1e-8), torque/RADIUS * max(0,min(1,(250-rpm)/90)))


def run(points, p, policy, kinds=None, *, step=2., detail=True):
    """Integrate m v dv/ds = sum(F) in short distance cells with midpoint forces."""
    if not 0<step<=10:
        raise ValueError("step")
    mass=p["weight"]+p["bike"]
    cda=.55*(p["height"]/175)**2*(.70+.38*sin(radians(p["posture"])))
    aero=.6*cda*293.15/(273.15+p["temp"])
    wet=int(p["rain"]>0)
    angle=radians(p["direction"])
    initial=remaining=p["battery"]*p["charge"]/100
    reserve_max=reserve=p["weight"]*70
    low=reserve
    sustainable=.8*p["watts"]
    top,lateral,braking=surface(p)
    caps=bend_limits(points,p,kinds,vertices=True)
    speed=elapsed=distance=ascent=work=walk=walk_time=peak=0.
    brake_work=resist_work=push_work=forced=0.
    rows=[]
    active=False
    for i,(a,b) in enumerate(zip(points,points[1:])):
        dz=b[2]-a[2]
        horizontal=hypot(b[0]-a[0],b[1]-a[1])
        grade=dz/horizontal
        length=hypot(horizontal,dz)
        wind=p["wind"]*((b[0]-a[0])*sin(angle)+(b[1]-a[1])*cos(angle))/horizontal
        force=mass*9.81*(grade+.008+.004*wet)/hypot(1,grade)
        ascent+=max(0,dz)
        kind=kinds[i] if kinds else "ride"
        foot=kind in ("walk","crossing")
        active=not foot and (grade>=p["threshold"]/100 or (active and grade>p["threshold"]*.005))
        enabled=not foot and grade>=0 and (policy in ("ANN","ALL") or (policy=="HILL" and active))
        count=max(2 if caps[i]==caps[i+1]==0 else 1,ceil(length/step))
        ds=length/count
        # The ANN gives the cruise demand. Feedback provides launch/acceleration assistance.
        soc=remaining/p["battery"]
        target=min(top,3.4+.6*soc if wet else (18+7*soc)/3.6)
        fraction=1.
        if enabled and policy=="ANN":
            fraction=predict([force/100,wind/8,wet,soc,aero/.5,p["watts"]*.95/200,p["motor"]/200])
        for j in range(count):
            left=(count-1-j)*ds
            limit=min(WALK_SPEED if foot else top,sqrt(caps[i+1]**2+2*braking*left))
            accel=0.8 if foot or p["slick"] else 1.35
            end=min(limit,sqrt(speed**2+2*accel*ds))
            human_cap=sustainable+(p["watts"]-sustainable)*min(1,reserve/(.2*reserve_max))
            cap=0.
            if enabled and remaining>1e-10:
                command=max(fraction,min(1,(target-speed)/3)) if policy=="ANN" else 1.
                cap=p["motor"]*command if command>.01 else 0.
            battery_force=remaining*2880/ds
            def forces(v1):
                vm=(speed+v1)*.5
                rel=vm+wind
                resist=force+aero*rel*abs(rel)
                demand=resist+mass*(v1*v1-speed*speed)/(2*ds)
                rider=min(120.,.95*human_cap/max(vm,1e-8))
                assist=min(battery_force,motor_force(vm,cap,p["torque"])) if cap else 0.
                return demand,rider,assist,resist

            demand,rider,assist,resist=forces(end)
            walking=foot
            if not foot and demand>rider+assist:
                lo,hi=0.,end
                for _ in range(32 if cap and remaining<.1 else 16):
                    mid=(lo+hi)*.5
                    need,h,m,_=forces(mid)
                    if need<=h+m:
                        lo=mid
                    else:
                        hi=mid
                end=lo
                # A torque-limited stall requires separate external pushing work.
                if end<.45 and limit>=.45:
                    end=min(limit,.75)
                    walking=True
                demand,rider,assist,resist=forces(end)
                if demand>rider+assist+1e-6:
                    walking=True
                if walking:
                    forced+=ds
            mean=(speed+end)*.5
            if mean<=0:
                raise ArithmeticError("zero speed interval")
            dt=ds/mean
            positive=max(0.,demand)
            brake=max(0.,-demand)
            pedal_force=0 if walking else min(rider,positive)
            drive=0 if walking else min(assist,positive-pedal_force)
            human=pedal_force*mean/.95
            motor=drive*mean
            if walking:
                walk+=ds
                walk_time+=dt
                push_work+=positive*ds
            if detail:
                gear,rpm=gearing(mean,human>0)
                if walking:
                    gear="횡단 · 하차" if kind=="crossing" else "끌고 이동"
                rows.append(dict(i=i,f=j/count,t=elapsed,d=distance,grade=grade*100,
                    speed=speed*3.6,end_speed=end*3.6,accel=(end-speed)/dt,
                    motor=motor,human=human,wind=wind,limit=cap,gear=gear,rpm=rpm,wh=remaining,
                    bend_limit=limit*3.6,brake=brake,walking=walking,
                    torque=drive*RADIUS,wheel_rpm=mean*60/2.168,reserve=100*reserve/reserve_max))
            remaining=max(0,remaining-drive*ds/2880)
            reserve=max(0,min(reserve_max,reserve+(sustainable-human)*dt*(.35 if human<sustainable else 1)))
            low=min(low,reserve)
            brake_work+=brake*ds
            resist_work+=resist*ds
            work+=human*dt
            elapsed+=dt
            distance+=ds
            speed=end
            peak=max(peak,end)
    balance=work*.95+(initial-remaining)*2880+push_work-resist_work-brake_work-.5*mass*speed**2
    return dict(rows=rows,time=elapsed,distance=distance,ascent=ascent,walk=walk,
                walk_time=walk_time,forced_walk=forced,energy=initial-remaining,work=work/1000,
                cda=cda,peak=peak*3.6,avg=distance*3.6/elapsed,
                riding_avg=(distance-walk)*3.6/(elapsed-walk_time) if elapsed>walk_time else 0.,
                final_reserve=100*reserve/reserve_max,min_reserve=100*low/reserve_max,brake_kj=brake_work/1000,balance_j=balance)


def compare(points, values, kinds=None):
    p = validate(values)
    return dict(fit=fit(p),modes={m:run(points,p,m,kinds) for m in ("OFF","ALL","HILL","ANN")})
