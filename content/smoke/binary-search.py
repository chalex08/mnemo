sorted_vals = [-1, 0, 3, 5, 9, 12]
for t in [9, -1, 12, 2, 13, -5]:
    print(binary_search(sorted_vals, t))
print(binary_search([], 5))
print(binary_search([7], 7))

a = [1, 3, 3, 3, 5, 8]
for t in [0, 3, 4, 8, 9]:
    print(lower_bound(a, t))
print(lower_bound([], 5))
print(lower_bound([7], 7))

print(rotated_min_index([4, 5, 6, 7, 0, 1, 2]))
print(rotated_min_index([1, 2, 3]))  # not rotated
print(rotated_min_index([2, 1]))
print(rotated_min_index([9]))
print(rotated_min_index([3, 4, 5, 1, 2]))
