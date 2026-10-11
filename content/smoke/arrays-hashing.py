def show(v: list[int]) -> None:
    print(" ".join(map(str, v)) or "-")


def show_groups(groups: list[list[str]]) -> None:
    canonical = sorted(sorted(g) for g in groups)
    print(" | ".join(" ".join(g) for g in canonical) if canonical else "-")


show(two_sum([2, 7, 11, 15], 9))
show(two_sum([3, 2, 4], 6))
show(two_sum([3, 3], 6))
show(two_sum([5], 10))
show(two_sum([], 1))
show(two_sum([-2147483648, 2147483647, 1], 2147483646))  # target - INT_MIN overflows int
show_groups(group_by_key(["eat", "tea", "tan", "ate", "nat", "bat"]))
show_groups(group_by_key(["ab", "ba", "ab", "c"]))
show_groups(group_by_key([""]))
show_groups(group_by_key([]))
