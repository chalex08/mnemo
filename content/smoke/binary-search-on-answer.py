def show_bool(b: bool) -> None:
    print("true" if b else "false")


print(ship_within_days([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5))
print(ship_within_days([3, 2, 2, 4, 1, 4], 3))
print(ship_within_days([1, 2, 3, 1, 1], 4))
print(ship_within_days([7], 1))
print(ship_within_days([5, 5, 5], 10))  # more days than items: heaviest item wins
print(ship_within_days([500, 500, 500, 500], 1))  # one day: the total

# The feasibility check on its own: monotone in capacity.
show_bool(can_ship([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5, 14))
show_bool(can_ship([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5, 15))
show_bool(can_ship([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5, 16))
