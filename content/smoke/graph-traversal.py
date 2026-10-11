def print_grid(g):
    print(f"rows={len(g)}")
    for row in g:
        print(" ".join(map(str, row)))


grid = [[1, 1, 0, 1], [1, 0, 0, 1], [1, 1, 1, 1]]
print_grid(grid_bfs(grid, [(0, 0)]))
print_grid(grid_bfs(grid, [(0, 0), (0, 3), (0, 0)]))  # multi-source with a duplicate
walled = [[1, 0, 1]]
print_grid(grid_bfs(walled, [(0, 0)]))  # unreachable cell stays -1
print_grid(grid_bfs([], []))  # empty grid
print(count_components(grid))
print(count_components([[1, 0, 1], [0, 1, 0], [1, 0, 1]]))
print(count_components([[0]]))
print(count_components([]))
