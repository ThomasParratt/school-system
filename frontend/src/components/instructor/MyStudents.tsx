import { useState } from "react";
import type { MyStudentsProps, MyStudent } from "../../types";
import DetailsModal from "../DetailsModal";
import ScrollArea from "../ScrollArea";
import FilterRow from "../FilterRow";

export default function MyStudents({ users, selection }: MyStudentsProps) {
    const [selectedUser, setSelectedUser] = useState<MyStudent | null>(null);

    return (
        <div className="flex flex-col flex-1 min-h-0">
            <div className="flex justify-between items-center mb-6">
                <h1 className="text-xl font-bold">My Students</h1>
            </div>
            <ScrollArea>
                <ol>
                    {users.map(user => (
                        <FilterRow
                            key={user.id}
                            label={`${user.secondName}, ${user.firstName}`}
                            pressed={selection.isSelected(user.id)}
                            onToggle={() => selection.toggle(user.id)}
                            onDetails={() => setSelectedUser(user)}
                        />
                    ))}
                </ol>
            </ScrollArea>
            {selectedUser && (
                <DetailsModal
                    title={`${selectedUser.firstName} ${selectedUser.secondName}`}
                    rows={[
                        ["First name", selectedUser.firstName],
                        ["Last name", selectedUser.secondName],
                        ["Email", selectedUser.email],
                        ["Comments", selectedUser.comments ?? ""],
                    ]}
                    onClose={() => setSelectedUser(null)}
                />
            )}
        </div>
    );
}