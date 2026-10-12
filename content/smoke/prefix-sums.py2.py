def show(v):
    print ' '.join(map(str, v)) or '-'  # str(), not repr(): no L suffix on longs


a = [3, -1, 4, 1, 5]
prefix = build_prefix(a)
show(prefix)
print prefix[4] - prefix[1]  # sum of a[1..3]
show(build_prefix([]))
show(build_prefix([2000000000, 2000000000]))  # would overflow int

print count_subarrays_with_sum([1, 1, 1], 2)
print count_subarrays_with_sum([1, -1, 0], 0)
print count_subarrays_with_sum([], 0)
print count_subarrays_with_sum([5], 5)

show(apply_range_adds(5, [[1, 3, 2], [2, 4, 3], [0, 2, -2]]))
show(apply_range_adds(1, [[0, 0, 7]]))
show(apply_range_adds(3, []))
