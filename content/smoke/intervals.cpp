int main() {
    vector<vector<vector<int>>> cases = {
        {},
        {{4, 6}},
        {{8, 10}, {1, 3}, {2, 6}, {15, 18}},
        {{1, 4}, {2, 3}},            // nested
        {{1, 2}, {2, 3}, {3, 4}},    // touching
        {{1, 5}, {1, 5}, {2, 3}, {6, 8}},
    };
    for (const auto& c : cases) {
        string s;
        for (const auto& iv : mergeIntervals(c))
            s += (s.empty() ? "" : " ") + ("[" + to_string(iv[0]) + "," + to_string(iv[1]) + "]");
        cout << (s.empty() ? "empty" : s) << " overlap=" << maxOverlap(c) << "\n";
    }
}
