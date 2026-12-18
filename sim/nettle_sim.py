# Verifies the two-accumulator netting design against uint64 wrap-around semantics.
import random
M = 1 << 64
def sub_wrap(a, b): return (a - b) % M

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
        debit  = sub_wrap(owes[p], owed[p])      # wraps when creditor
        credit = sub_wrap(owed[p], owes[p])      # wraps when debtor
        nd = debit  if is_debtor else 0
        nc = 0      if is_debtor else credit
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
