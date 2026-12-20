# Verifies the two-accumulator netting design against uint64 wrap-around semantics.
import random
M = 1 << 64
MAX_OBLIGATION = 10**15   # mirrors Nettle.MAX_OBLIGATION (FHE.min clamp on every submitted entry)
def sub_wrap(a, b): return (a - b) % M


def net_of(owes_p, owed_p):
    """The contract's computeNet: both wrapped differences, select the one that did not wrap."""
    is_debtor = owes_p > owed_p
    debit = sub_wrap(owes_p, owed_p)      # wraps when creditor
    credit = sub_wrap(owed_p, owes_p)     # wraps when debtor
    return (debit if is_debtor else 0), (0 if is_debtor else credit)


def net_round(matrix):
    """matrix[i][j] = what i owes j. Mirrors the contract: entries clamped to MAX_OBLIGATION, the
    diagonal skipped, owes/owed accumulated per member. Returns (netDebit[], netCredit[], totalGross, totalNet)."""
    n = len(matrix)
    owes = [0] * n; owed = [0] * n; gross = 0
    for i in range(n):
        for j in range(n):
            if i == j:
                continue
            v = min(matrix[i][j], MAX_OBLIGATION)
            owes[i] += v; owed[j] += v; gross += v
    debits = []; credits = []
    for p in range(n):
        nd, nc = net_of(owes[p], owed[p])
        debits.append(nd); credits.append(nc)
    return debits, credits, gross, sum(debits)


def main():
    random.seed(7)
    bad = 0
    for trial in range(20000):
        n = random.randint(4, 8)
        obl = {}
        for i in range(n):
            for j in range(n):
                if i != j and random.random() < 0.5:
                    obl[(i, j)] = random.randint(1, 10**9)   # i owes j
        owes = [0]*n; owed = [0]*n
        for (i, j), v in obl.items():
            owes[i] += v; owed[j] += v
        debits = []; credits = []
        for p in range(n):
            is_debtor = owes[p] > owed[p]
            nd, nc = net_of(owes[p], owed[p])
            debits.append(nd); credits.append(nc)
            # correctness of the selected value
            if is_debtor and nd != owes[p] - owed[p]: bad += 1
            if not is_debtor and nc != owed[p] - owes[p]: bad += 1
            # the discarded intermediate IS a wrapped garbage value - must never be exposed
        if sum(debits) != sum(credits): bad += 1

    print("trials: 20000   invariant violations:", bad)
    print()
    # demonstrate the leak if an intermediate is ever exposed
    owes_p, owed_p = 500, 1200
    print("party owes 500, is owed 1200 -> creditor")
    print("  selected net credit :", sub_wrap(owed_p, owes_p))
    print("  DISCARDED intermediate (owes-owed, wrapped):", sub_wrap(owes_p, owed_p))
    print("  recovering true difference from it: 2^64 -", sub_wrap(owes_p, owed_p), "=", M - sub_wrap(owes_p, owed_p))


if __name__ == "__main__":
    main()
