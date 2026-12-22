"""Independent check of the sandbox model. Shares no code with the page.

1. "exact": PV is the closed-form sum of step responses of the process to every change of the valve
   (no numerical integration), the controller is the formula from the task with a running sum of errors.
2. "ideal": continuous PID, no sample time, very small Euler step. Shows what the sample time adds.
Limit from the task: PV differs by no more than 0.5 % of scale.
"""
import json, sys
import numpy as np

def sp_at(a, t): return a['sp1'] if t >= a['tsp'] - 1e-9 else a['sp0']

def response(o, tau):
    """PV after a unit step of the input, tau = time since the step."""
    x = np.maximum(tau - o['L'], 0.0)
    return o['K'] * (1 - np.exp(-x / o['T'])) if o['type'] == 'self' else o['kr'] * x

def exact(S, c, tq):
    o, a, Ts = S['obj'], S['act'], S['meas']['ts']
    n = int(np.ceil(a['dur'] / Ts - 1e-9)) + 1
    tk, du = np.arange(n) * Ts, np.zeros(n)
    dist = lambda t: a['d'] * response(o, np.asarray(t) - a['td'])
    kp, ti, td = c['p'], c['i'], c['d']
    esum, dstate, u_prev, y_prev = 0.0, 0.0, a['u0'], a['sp0']
    for k in range(n):
        y = a['sp0'] + float(np.dot(du[:k], response(o, tk[k] - tk[:k]))) + float(dist(tk[k]))
        e = sp_at(a, tk[k]) - y
        if td > 0:
            tf = td / c['n']
            dstate = dstate * tf / (tf + Ts) + (y - y_prev) / (tf + Ts)
        v = a['u0'] + kp * (e + esum * Ts / ti - td * dstate)
        u = min(max(v, c['umin']), c['umax'])
        if not (c['aw'] and ((v > c['umax'] and e > 0) or (v < c['umin'] and e < 0))):
            esum += e
        du[k], u_prev, y_prev = u - u_prev, u, y
    out = np.full(len(tq), float(a['sp0'])) + dist(tq)
    for t0, d in zip(tk, du):
        if d: out += d * response(o, tq - t0)
    return out

def ideal(S, c, tq, h):
    o, a = S['obj'], S['act']
    n = int(round(a['dur'] / h)) + 1
    nd, us, ys = int(round(o['L'] / h)), np.zeros(n), np.zeros(n)
    y, integ, yf = float(a['sp0']), 0.0, float(a['sp0'])
    kp, ti, td = c['p'], c['i'], c['d']
    for k in range(n):
        t = k * h; ys[k] = y; e = sp_at(a, t) - y
        dy = (y - yf) * c['n'] / td if td > 0 else 0.0
        yf += h * dy
        v = a['u0'] + kp * (e + integ / ti - td * dy)
        u = min(max(v, c['umin']), c['umax'])
        if not (c['aw'] and ((v > c['umax'] and e > 0) or (v < c['umin'] and e < 0))): integ += h * e
        us[k] = u + (a['d'] if t >= a['td'] - 1e-9 else 0.0)
        x = (us[k - nd] if k >= nd else a['u0']) - a['u0']
        y += h * ((o['K'] * x - (y - a['sp0'])) / o['T'] if o['type'] == 'self' else o['kr'] * x)
    return np.interp(tq, np.arange(n) * h, ys)

def nonlinear(S, c, tq):
    """Equal-percentage valve and unequal rise and fall. The input of the process is constant within a sample
    (dead time is a whole number of samples), so PV moves along one exact exponential or straight line."""
    o, a, Ts = S['obj'], S['act'], S['meas']['ts']
    eq, zero = S['valve']['ch'] == 'eq', {'flow': 0.0, 'temp': 10.0}.get(S['proc'] if o['type'] == 'self' else '')
    f = (lambda x: 100 * (np.exp(np.log(50) * x / 100) - 1) / 49) if eq else (lambda x: x)
    if zero is not None:
        q0 = (a['sp0'] - zero) / o['K']; x0 = 100 * np.log(1 + 49 * q0 / 100) / np.log(50) if eq else q0
        thru = lambda x: f(x)
    else:
        x0 = a['u0']; h = 1e-4; tilt = (f(x0 + h) - f(x0 - h)) / (2 * h); thru = lambda x: x0 + (f(x) - f(x0)) / tilt; q0 = x0
    n, nd = int(np.ceil(a['dur'] / Ts - 1e-9)) + 1, int(round(o['L'] / Ts))
    kp, ti, td = c['p'], c['i'], c['d']; ys = np.zeros(n); v = np.full(n + nd, q0)
    y, integ, dst, yp = float(a['sp0']), x0, 0.0, float(a['sp0'])
    for k in range(n):
        ys[k] = y; t = k * Ts; e = sp_at(a, t) - y
        if td > 0: tf = td / c['n']; dst = dst * tf / (tf + Ts) + (y - yp) / (tf + Ts)
        yp = y; raw = kp * e + integ - kp * td * dst; u = min(max(raw, c['umin']), c['umax']); inc = kp / ti * Ts * e
        if not (c['aw'] and ((raw > c['umax'] and inc > 0) or (raw < c['umin'] and inc < 0))): integ += inc
        d = a['d'] if t >= a['td'] - 1e-9 else 0.0; q = thru(u)
        v[k + nd] = q + d * (min(1, q / q0) if zero is not None else 1)
        x = v[k]
        if o['type'] == 'self':
            to = zero + o['K'] * max(0, x) if zero is not None else a['sp0'] + o['K'] * (x - x0)
            tau = o['T2'] if o['T2'] and to < y else o['T']; y = to + (y - to) * np.exp(-Ts / tau)
        else: y += o['kr'] * (x - x0) * Ts
    return np.interp(tq, np.arange(n) * Ts, ys)

ok = True
print(f"{'Сценарий':34}{'':3}{'точный расчёт':>16}{'идеальный ПИД':>16}")
for r in json.load(open(sys.argv[1])):
    S, c, t, pv = r['S'], r['S'][r['w']], np.array(r['t']), np.array(r['pv'])
    if r.get('nl'):
        e1 = np.abs(nonlinear(S, c, t) - pv); k = np.arange(len(t)) % round(S['meas']['ts'] / t[1]) == 0; e1 = e1[k].max(); ok &= e1 <= 0.5
        print(f"{r['name']:34}{r['w']:3}{e1:14.4f} %{'нелинейный':>16}"); continue
    e1 = np.abs(exact(S, c, t) - pv).max()
    e2 = np.abs(ideal(S, c, t, S['meas']['ts'] / 50) - pv).max()
    ok &= e1 <= 0.5
    print(f"{r['name']:34}{r['w']:3}{e1:14.4f} %{e2:14.4f} %")
print('ПРОЙДЕНО' if ok else 'НЕ ПРОЙДЕНО', '(допуск 0,5 % шкалы)')
sys.exit(not ok)
