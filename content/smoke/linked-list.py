def build(vals):
    dummy = ListNode()
    tail = dummy
    for v in vals:
        tail.next = ListNode(v)
        tail = tail.next
    return dummy.next


def show(head):
    out = []
    while head:
        out.append(str(head.val))
        head = head.next
    return " ".join(out) if out else "empty"


cases = [[], [7], [1, 2], [1, 2, 3, 4, 5], [2, 2, 1, 2, 3, 2]]
for c in cases:
    mid = middle_node(build(c))
    print("middle:", mid.val if mid else "none")
    print("reverse:", show(reverse_list(build(c))))
    print("remove 2:", show(remove_value(build(c), 2)))
