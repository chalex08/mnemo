void print(const vector<vector<int>>& sets) {
    string out;
    for (const auto& s : sets) {
        string inner;
        for (int x : s) inner += (inner.empty() ? "" : ",") + to_string(x);
        out += (out.empty() ? "" : " ") + ("[" + inner + "]");
    }
    cout << sets.size() << ": " << out << "\n";
}

int main() {
    print(subsets({}));
    print(subsets({5}));
    print(subsets({1, 2, 3}));
    print(subsets({2, 2}));
    print(combine(4, 2));
    print(combine(3, 3));
    print(combine(2, 0));
}
