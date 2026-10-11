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
        {3, 9, 20, nullopt, nullopt, 15, 7},
        {1, 2, nullopt, 3, nullopt, 4},
        {1, 2, 3, 4, 5, 6, 7, nullopt, 8},
    };
    for (const auto& c : cases) {
        auto levels = levelOrder(build(c));
        if (levels.empty()) cout << "empty";
        for (size_t d = 0; d < levels.size(); ++d) {
            if (d) cout << " | ";
            for (size_t j = 0; j < levels[d].size(); ++j) cout << (j ? " " : "") << levels[d][j];
        }
        cout << "\n";
    }
}
