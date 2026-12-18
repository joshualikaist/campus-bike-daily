"""Learn the minimum assist fraction for a charge-dependent cruise target."""
import os
os.environ["OPENBLAS_NUM_THREADS"]="1"
import json
from pathlib import Path
from time import perf_counter
import numpy as np

def dataset(n,rng):
    grade=rng.uniform(0,.18,n)**1.3*1.7
    mass=rng.uniform(55,160,n)
    wind=rng.uniform(-8,8,n)
    wet=rng.integers(0,2,n)
    soc=rng.random(n)
    aero=rng.uniform(.18,.55,n)
    human=.95*rng.uniform(50,240,n)
    cap=rng.uniform(50,350,n)
    force=mass*9.81*(grade+.008+.004*wet)/np.hypot(1,grade)
    # The teacher chooses a lower cruising speed with less available charge.
    v=np.where(wet,3.4+.6*soc,(18+7*soc)/3.6)
    target=np.clip((v*(force+aero*(v+wind)*np.abs(v+wind))-human)/cap,0,1)
    x=np.column_stack([force/100,wind/8,wet,soc,aero/.5,human/200,cap/200])
    return x,target[:,None]

def train():
    start=perf_counter()
    rng=np.random.default_rng(201)
    x,y=dataset(12000,rng)
    test,truth=dataset(3000,rng)
    mean,std=x.mean(0),x.std(0)
    x,test=(x-mean)/std,(test-mean)/std
    w=rng.normal(0,.35,(7,24))
    b=np.zeros(24)
    v=rng.normal(0,.2,(24,1))
    c=np.zeros(1)
    params=[w,b,v,c]
    m=[np.zeros_like(p) for p in params]
    s=[p.copy() for p in m]
    step=0
    def forward(a):
        h=np.tanh(a@w+b)
        return h,1/(1+np.exp(-(h@v+c)))
    history=[]
    for epoch in range(121):
        if epoch%10==0:
            history.append(round(float(abs(forward(x)[1]-y).mean()),5))
        if epoch==120: break
        for batch in np.array_split(rng.permutation(len(x)),60):
            a=x[batch]
            h,pred=forward(a)
            delta=(pred-y[batch])*pred*(1-pred)/len(a)
            hidden=(delta@v.T)*(1-h*h)
            grads=[a.T@hidden,hidden.sum(0),h.T@delta,delta.sum(0)]
            step+=1
            for j,(p,g) in enumerate(zip(params,grads)):
                m[j]=.9*m[j]+.1*g
                s[j]=.999*s[j]+.001*g*g
                p-=.005*(m[j]/(1-.9**step))/(np.sqrt(s[j]/(1-.999**step))+1e-8)
    mae=float(abs(forward(test)[1]-truth).mean())
    stats=dict(seed=201,train=12000,test=3000,epochs=120,mae=mae,history=history,
               baseline=float(abs(truth-y.mean()).mean()),seconds=round(perf_counter()-start,3))
    print(stats)
    model=dict(mean=mean.tolist(),std=std.tolist(),weights=w.T.tolist(),bias=b.tolist(),
               output=v.ravel().tolist(),intercept=float(c[0]),stats=stats)
    (Path(__file__).resolve().parents[1]/"model.json").write_text(json.dumps(model),encoding="utf8")

if __name__=="__main__":
    train()
