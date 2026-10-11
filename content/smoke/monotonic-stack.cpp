void show(const vector<int>& v) {
    if (v.empty()) cout << "-";
    for (size_t i = 0; i < v.size(); ++i) cout << (i ? " " : "") << v[i];
    cout << "\n";
}

int main() {
    show(nextGreaterIndex({2, 1, 2, 4, 3}));
    show(nextGreaterIndex({5, 4, 3}));
    show(nextGreaterIndex({1, 1, 1}));  // equal is not greater
    show(nextGreaterIndex({7}));
    show(nextGreaterIndex({}));

    cout << largestRectangle({2, 1, 5, 6, 2, 3}) << "\n";
    cout << largestRectangle({2, 4}) << "\n";
    cout << largestRectangle({3, 3, 3}) << "\n";
    cout << largestRectangle({}) << "\n";
    cout << largestRectangle({100000, 100000, 100000}) << "\n";  // 3e5 fits, but h * w can exceed int in general
}
