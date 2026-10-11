def print_vec(v):
    print("[" + " ".join(map(str, v)) + "]")


m3 = [[1, 2, 3], [4, 5, 6], [7, 8, 9]]
rotate_clockwise(m3)
for row in m3:
    print_vec(row)
m1 = [[42]]
rotate_clockwise(m1)
print_vec(m1[0])
print_vec(spiral_order([[1, 2, 3], [4, 5, 6], [7, 8, 9]]))
print_vec(spiral_order([[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12]]))
print_vec(spiral_order([[1], [2], [3]]))  # single column
print_vec(spiral_order([[1, 2, 3]]))  # single row
print_vec(spiral_order([]))
