a = [1, 3, 3, 3, 5, 8]
for t in [0, 3, 4, 8, 9]:
    print(lower_bound(a, t))
print(lower_bound([], 5))
print(lower_bound([7], 7))

print(rotated_min_index([4, 5, 6, 7, 0, 1, 2]))
print(rotated_min_index([1, 2, 3]))  # not rotated
print(rotated_min_index([2, 1]))
print(rotated_min_index([9]))

# first_true on a numeric range: smallest x in [0, 100) with x * x >= 50.
print(first_true(0, 100, lambda x: x * x >= 50))
print(first_true(0, 5, lambda _: False))  # none -> hi
