def show(v: list[int]) -> None:
    print(" ".join(map(str, v)) or "-")


print(max_window_sum([2, 1, 5, 1, 3, 2], 3))
print(max_window_sum([-4, -2, -7], 1))  # all negative: best is not 0
print(max_window_sum([4, 4], 2))  # k == n: a single window
print(max_window_sum([1, 2], 2))
print(max_window_sum([5], 1))

show(permutation_windows("cbaebabacd", "abc"))
show(permutation_windows("abab", "ab"))
show(permutation_windows("a", "ab"))
show(permutation_windows("aaa", "a"))
