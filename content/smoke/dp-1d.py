cases = [[1, 2, 3, 1], [2, 7, 9, 3, 1], [], [5], [4, 4, 4, 4], [2, 1, 1, 2]]
for nums in cases:
    print(rob(nums), rob_memo(nums))
