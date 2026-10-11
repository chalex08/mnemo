void printVec(const vector<int>& v) {
    cout << "[";
    for (size_t i = 0; i < v.size(); ++i) cout << (i ? " " : "") << v[i];
    cout << "]\n";
}

int main() {
    vector<vector<int>> m3{{1, 2, 3}, {4, 5, 6}, {7, 8, 9}};
    rotateClockwise(m3);
    for (const auto& row : m3) printVec(row);
    vector<vector<int>> m1{{42}};
    rotateClockwise(m1);
    printVec(m1[0]);
    printVec(spiralOrder({{1, 2, 3}, {4, 5, 6}, {7, 8, 9}}));
    printVec(spiralOrder({{1, 2, 3, 4}, {5, 6, 7, 8}, {9, 10, 11, 12}}));
    printVec(spiralOrder({{1}, {2}, {3}}));     // single column
    printVec(spiralOrder({{1, 2, 3}}));         // single row
    printVec(spiralOrder({}));
}
