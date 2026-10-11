from collections import deque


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
    [1, 2, 3, 4, 5],
    [1, 2, None, 3, None, 4],
    [1, 2, 3, None, None, 4, 5, 6, None, None, 7, 8],
]
for c in cases:
    print(diameter_of_binary_tree(build(c)))
