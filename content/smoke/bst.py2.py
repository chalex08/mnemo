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
    [5],
    [5, 3, 8, 1, 4, 7, 9],
    [5, 3, 8, 1, 6],  # 6 sits in the left subtree of 5: invalid
    [2, 2],  # duplicate: invalid (strict ordering)
    [-(2 ** 31), None, 2 ** 31 - 1],  # extreme keys: valid
]
for c in cases:
    root = build(c)
    found = search_bst(root, 4)
    print 'true' if is_valid_bst(root) else 'false', found.val if found else 'null', kth_smallest(root, 2)
