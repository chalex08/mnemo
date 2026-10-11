def print_dist(v):
    print(" ".join(map(str, v)))


# 0 -> 1 (4), 0 -> 2 (1), 2 -> 1 (2), 1 -> 3 (1), 2 -> 3 (5); node 4 unreachable
adj = [[(1, 4), (2, 1)], [(3, 1)], [(1, 2), (3, 5)], [], []]
print_dist(dijkstra(adj, 0))
print_dist(dijkstra(adj, 2))
print_dist(dijkstra([[]], 0))  # single node
print_dist(dijkstra([[(1, 0), (1, 3)], [(0, 0)]], 1))  # zero weights + parallel edges
print_dist(dijkstra([[(1, 1000000000)], [(2, 1000000000)], [(3, 1000000000)], []], 0))  # needs 64-bit
