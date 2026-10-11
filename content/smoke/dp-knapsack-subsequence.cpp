int main() {
    cout << knapsack01({1, 3, 4, 5}, {1, 4, 5, 7}, 7) << "\n";
    cout << knapsack01({2}, {10}, 1) << "\n";          // item too heavy
    cout << knapsack01({}, {}, 5) << "\n";
    cout << knapsack01({3, 3}, {5, 5}, 3) << "\n";      // duplicates: each used once
    cout << minCoins({1, 2, 5}, 11) << "\n";
    cout << minCoins({2}, 3) << "\n";                  // impossible
    cout << minCoins({7}, 0) << "\n";
    cout << minCoins({3}, 9) << "\n";                  // reuse of one coin
    cout << lisLength({10, 9, 2, 5, 3, 7, 101, 18}) << "\n";
    cout << lisLength({7, 7, 7}) << "\n";              // strictly increasing
    cout << lisLength({}) << "\n";
    cout << lisLength({4}) << "\n";
}
