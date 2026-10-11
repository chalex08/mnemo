# Build a tree from LeetCode-style level order (None = missing child).
def build(vals):
    if not vals or vals[0] is None:
        return None
    root = TreeNode(vals[0])
    q = deque([root])
    i = 1
    while q and i < len(vals):
        node = q.popleft()
        if i < len(vals) and vals[i] is not None:
            node.left = TreeNode(vals[i])
            q.append(node.left)
        i += 1
        if i < len(vals) and vals[i] is not None:
            node.right = TreeNode(vals[i])
            q.append(node.right)
        i += 1
    return root


cases = [
    [],
    [1],
    [3, 9, 20, None, None, 15, 7],
    [1, 2, None, 3, None, 4],
    [1, 2, 3, 4, 5, 6, 7, None, 8],
]
for c in cases:
    levels = level_order(build(c))
    print(" | ".join(" ".join(map(str, lv)) for lv in levels) if levels else "empty")
