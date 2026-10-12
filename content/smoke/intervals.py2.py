cases = [
    [],
    [[4, 6]],
    [[8, 10], [1, 3], [2, 6], [15, 18]],
    [[1, 4], [2, 3]],  # nested
    [[1, 2], [2, 3], [3, 4]],  # touching
    [[1, 5], [1, 5], [2, 3], [6, 8]],
]
for c in cases:
    s = " ".join("[%d,%d]" % (a, b) for a, b in merge_intervals(c))
    print "%s overlap=%d" % (s or "empty", max_overlap(c))
