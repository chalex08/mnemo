// Build a tree from LeetCode-style level order (nullopt = missing child).
TreeNode* build(const vector<optional<int>>& vals) {
    if (vals.empty() || !vals[0]) return nullptr;
    TreeNode* root = new TreeNode(*vals[0]);
    queue<TreeNode*> q;
    q.push(root);
    size_t i = 1;
    while (!q.empty() && i < vals.size()) {
        TreeNode* node = q.front();
        q.pop();
        if (i < vals.size() && vals[i]) q.push(node->left = new TreeNode(*vals[i]));
        ++i;
        if (i < vals.size() && vals[i]) q.push(node->right = new TreeNode(*vals[i]));
        ++i;
    }
    return root;
}

int main() {
    vector<vector<optional<int>>> cases = {
        {},
        {5},
        {5, 3, 8, 1, 4, 7, 9},
        {5, 3, 8, 1, 6},                       // 6 sits in the left subtree of 5: invalid
        {2, 2},                                // duplicate: invalid (strict ordering)
        {INT_MIN, nullopt, INT_MAX},           // extreme keys: valid
    };
    for (const auto& c : cases) {
        TreeNode* root = build(c);
        TreeNode* found = searchBST(root, 4);
        cout << (isValidBST(root) ? "true" : "false") << " "
             << (found ? to_string(found->val) : "null") << " "
             << kthSmallest(root, 2) << "\n";
    }
}
