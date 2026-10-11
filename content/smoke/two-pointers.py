def show_pair(p: tuple[int, int]) -> None:
    print(p[0], p[1])


def dedupe(a: list[int]) -> None:
    n = remove_duplicates_sorted(a)
    print(f"{n}:" + "".join(f" {x}" for x in a[:n]))


show_pair(pair_with_sum([1, 3, 4, 6, 9], 10))
show_pair(pair_with_sum([2, 2], 4))
show_pair(pair_with_sum([5], 10))
show_pair(pair_with_sum([], 0))
show_pair(pair_with_sum([-3, 0, 2, 8], 100))
show_pair(pair_with_sum([2000000000, 2000000000], -294967296))  # int overflow would fake a match

dedupe([1, 1, 2, 3, 3, 3, 4])
dedupe([7])
dedupe([])
dedupe([0, 0, 0])
