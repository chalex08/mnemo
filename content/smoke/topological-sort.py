def print_order(v):
    print("[" + " ".join(map(str, v)) + "]")


print_order(topo_sort(4, [(0, 1), (0, 2), (1, 3), (2, 3)]))
print_order(topo_sort(3, [(0, 1), (1, 2), (2, 0)]))  # cycle
print_order(topo_sort(4, [(3, 0), (0, 1), (0, 1)]))  # duplicate edge, isolated node 2
print_order(topo_sort(1, []))
print_order(topo_sort(0, []))
print_order(topo_sort(3, [(0, 1), (1, 1)]))  # self-loop is a cycle
