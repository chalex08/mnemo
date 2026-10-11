print(knapsack01([1, 3, 4, 5], [1, 4, 5, 7], 7))
print(knapsack01([2], [10], 1))  # item too heavy
print(knapsack01([], [], 5))
print(knapsack01([3, 3], [5, 5], 3))  # duplicates: each used once
print(min_coins([1, 2, 5], 11))
print(min_coins([2], 3))  # impossible
print(min_coins([7], 0))
print(min_coins([3], 9))  # reuse of one coin
print(lis_length([10, 9, 2, 5, 3, 7, 101, 18]))
print(lis_length([7, 7, 7]))  # strictly increasing
print(lis_length([]))
print(lis_length([4]))
