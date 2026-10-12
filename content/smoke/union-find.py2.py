def b(x):
    return "true" if x else "false"


uf = UnionFind(6)
edges = [(0, 1), (1, 2), (3, 4), (2, 0), (4, 3), (2, 2), (5, 0)]
for a, c in edges:
    print "%d-%d %s" % (a, c, b(uf.union(a, c)))
print "components %d" % uf.components
print b(uf.find(2) == uf.find(5))
print b(uf.find(0) == uf.find(3))
single = UnionFind(1)
print "components %d %s" % (single.components, b(single.union(0, 0)))
