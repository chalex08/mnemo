int main() {
    cout << minPathSum({{1, 3, 1}, {1, 5, 1}, {4, 2, 1}}) << "\n";
    cout << minPathSum({{1, 2, 3}, {4, 5, 6}}) << "\n";
    cout << minPathSum({{7}}) << "\n";
    cout << minPathSum({{1}, {2}, {3}}) << "\n";   // single column
    cout << minPathSum({{2, 2, 2, 2}}) << "\n";      // single row
    cout << minPathSum({}) << "\n";
}
