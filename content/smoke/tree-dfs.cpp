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
        {1},
        {1, 2, 3, 4, 5},
        {1, 2, nullopt, 3, nullopt, 4},
        {1, 2, 3, nullopt, nullopt, 4, 5, 6, nullopt, nullopt, 7, 8},
    };
    for (const auto& c : cases) cout << diameterOfBinaryTree(build(c)) << "\n";
}
