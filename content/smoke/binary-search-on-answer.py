print(min_capacity([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5))
print(min_capacity([3, 2, 2, 4, 1, 4], 3))
print(min_capacity([1, 2, 3, 1, 1], 4))
print(min_capacity([7], 1))
print(min_capacity([5, 5, 5], 10))  # more days than items: heaviest item wins
print(min_capacity([1000000000, 1000000000, 1000000000], 1))  # sum exceeds int

# min_feasible directly: smallest x in [1, 1e12] with x * x >= 1e12 + 1 (integer sqrt, rounded up).
print(min_feasible(1, 1000000000000, lambda x: x >= 1000000000000 // x + 1))
print(min_feasible(4, 4, lambda _: True))  # single-point range
