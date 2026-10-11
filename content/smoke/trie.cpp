int main() {
    Trie t;
    cout << (t.search("") ? "true" : "false") << " " << (t.startsWith("") ? "true" : "false") << "\n";
    for (string w : {"apple", "app", "apply", "bat", "app"}) t.insert(w);
    for (string q : {"app", "appl", "apple", "applz", "ba", "bat", "cat", ""}) {
        cout << q << ": " << (t.search(q) ? "true" : "false") << " " << (t.startsWith(q) ? "true" : "false") << "\n";
    }
}
