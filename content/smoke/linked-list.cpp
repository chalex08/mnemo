ListNode* build(const vector<int>& vals) {
    ListNode dummy;
    ListNode* tail = &dummy;
    for (int v : vals) tail = tail->next = new ListNode(v);
    return dummy.next;
}

string show(ListNode* head) {
    string s;
    for (ListNode* n = head; n; n = n->next) s += (s.empty() ? "" : " ") + to_string(n->val);
    return s.empty() ? "empty" : s;
}

int main() {
    vector<vector<int>> cases = {{}, {7}, {1, 2}, {1, 2, 3, 4, 5}, {2, 2, 1, 2, 3, 2}};
    for (const auto& c : cases) {
        ListNode* mid = middleNode(build(c));
        cout << "middle: " << (mid ? to_string(mid->val) : "none") << "\n";
        cout << "reverse: " << show(reverseList(build(c))) << "\n";
        cout << "remove 2: " << show(removeValue(build(c), 2)) << "\n";
    }
}
