def show(v: list[int]) -> None:
    print(" ".join(map(str, v)) or "-")


show(next_greater_index([2, 1, 2, 4, 3]))
show(next_greater_index([5, 4, 3]))
show(next_greater_index([1, 1, 1]))  # equal is not greater
show(next_greater_index([7]))
show(next_greater_index([]))

print(largest_rectangle([2, 1, 5, 6, 2, 3]))
print(largest_rectangle([2, 4]))
print(largest_rectangle([3, 3, 3]))
print(largest_rectangle([]))
print(largest_rectangle([100000, 100000, 100000]))  # 3e5 fits, but h * w can exceed int in general
