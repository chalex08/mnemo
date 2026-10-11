def show_opt(v: int | None) -> None:
    print("none" if v is None else v)


def show(v: list[int]) -> None:
    print(" ".join(map(str, v)) or "-")


show_opt(max_window_sum([2, 1, 5, 1, 3, 2], 3))
show_opt(max_window_sum([-4, -2, -7], 1))
show_opt(max_window_sum([4, 4], 2))
show_opt(max_window_sum([1, 2], 3))
show_opt(max_window_sum([], 1))

show(permutation_windows("cbaebabacd", "abc"))
show(permutation_windows("abab", "ab"))
show(permutation_windows("a", "ab"))
show(permutation_windows("aaa", "a"))
