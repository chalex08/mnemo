def show(sets):
    out = " ".join("[" + ",".join(map(str, s)) + "]" for s in sets)
    print "%d: %s" % (len(sets), out)


show(subsets([]))
show(subsets([5]))
show(subsets([1, 2, 3]))
show(subsets([2, 2]))
show(combine(4, 2))
show(combine(3, 3))
show(combine(2, 0))
