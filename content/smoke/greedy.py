schedules = [
    [],
    [[1, 2]],
    [[1, 3], [2, 4], [3, 5], [0, 7]],
    [[1, 2], [2, 3], [3, 4]],  # touching ends are compatible
    [[1, 10], [2, 3], [4, 5], [6, 7]],
    [[5, 6], [5, 6], [5, 6]],  # duplicates
]
for s in schedules:
    print(max_non_overlapping(s))
jumps = [[0], [2, 3, 1, 1, 4], [3, 2, 1, 0, 4], [1, 0], [2, 0, 0]]
for j in jumps:
    print("true" if can_reach_end(j) else "false")
