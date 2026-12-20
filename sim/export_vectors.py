"""Writes test/vectors/sim_vectors.json: netting cases with the Python sim's expected outputs.
test/NettleParity.t.sol replays every case through a real Nettle round and asserts equality to the unit.
Stdlib only, fixed seed, deterministic. Run from the repo root:  python sim/export_vectors.py
"""
import json
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from nettle_sim import MAX_OBLIGATION, net_round  # noqa: E402

U = 10**6


def zeros(n):
    return [[0] * n for _ in range(n)]


def case(name, matrix):
    nd, nc, gross, net = net_round(matrix)
    return {
        "name": name,
        "n": len(matrix),
        "matrix": [[str(v) for v in row] for row in matrix],
        "netDebit": [str(v) for v in nd],
        "netCredit": [str(v) for v in nc],
        "totalGross": str(gross),
        "totalNet": str(net),
    }


def demo():
    m = zeros(5)
    m[0][1] = m[1][2] = m[2][3] = m[3][4] = m[4][0] = 800_000 * U
    m[0][2] = 100_000 * U
    m[3][0] = 20_000 * U
    m[1][4] = 80_000 * U
    return m


def cycle3():
    m = zeros(4)
    m[0][1] = m[1][2] = m[2][0] = 7_000 * U  # pure 3-cycle, desk 3 idle: every net is zero
    return m


def brief():
    m = zeros(4)
    m[0][1] = 500   # desk 0 owes 500
    m[2][0] = 1200  # and is owed 1200 -> net credit 700 (the brief's creditor example)
    return m


def clamp():
    m = zeros(4)
    m[0][1] = 5 * 10**15           # clamps to 1e15
    m[1][2] = MAX_OBLIGATION + 1   # clamps to 1e15
    m[2][3] = MAX_OBLIGATION       # exactly at the cap
    m[3][0] = (1 << 64) - 1        # uint64 max clamps to 1e15
    m[0][2] = 3 * U
    return m


def rand(rng, n):
    m = zeros(n)
    for i in range(n):
        for j in range(n):
            if i != j and rng.random() >= 0.3:
                m[i][j] = rng.randint(1, 10**12)
    return m


def main():
    rng = random.Random(20260101)
    cases = [
        case("demo_5_desks", demo()),
        case("pure_3_cycle_n4", cycle3()),
        case("brief_500_1200", brief()),
        case("all_zeros_n5", zeros(5)),
        case("clamp_above_max_obligation", clamp()),
    ]
    for k, n in enumerate([4, 5, 6, 7, 8, 4, 8]):
        cases.append(case(f"random_{k}_n{n}", rand(rng, n)))
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "test", "vectors", "sim_vectors.json")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", newline="\n") as f:
        json.dump({"maxObligation": str(MAX_OBLIGATION), "caseCount": len(cases), "cases": cases}, f, indent=1)
        f.write("\n")
    print("wrote", len(cases), "cases to", os.path.normpath(out))


if __name__ == "__main__":
    main()
