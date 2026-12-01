import { useState } from "react";
import type { MyStudentsProps, User } from "../../types";
import { useEscapeKey } from "../../hooks/useEscapeKey";
import ScrollArea from "../ScrollArea";

export default function MyStudents({ users }: MyStudentsProps) {
    const [selectedUser, setSelectedUser] = useState<User | null>(null);
    useEscapeKey(selectedUser !== null, () => setSelectedUser(null));

    return (
        <div className="flex flex-col flex-1 min-h-0">
            <div className="flex justify-between items-center mb-6">
                <h1 className="text-xl font-bold">My Students</h1>
            </div>
            <ScrollArea>
                <ol>
                    {users.map(user => (
                        <li key={user.id} className="mb-1">
                            <button
                                type="button"
                                onClick={() => setSelectedUser(user)}
                                className="w-full text-left px-2 py-1 rounded cursor-pointer hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-indigo-600"
                            >
                                <span className="block truncate" title={`${user.secondName}, ${user.firstName}`}>
                                    {user.secondName}, {user.firstName}
                                </span>
                            </button>
                        </li>
                    ))}
                </ol>
            </ScrollArea>
            {selectedUser && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30" onClick={() => setSelectedUser(null)}>
                    <div className="bg-white p-6 rounded shadow-lg w-[420px] relative" onClick={(e) => e.stopPropagation()}>
                    
                        <button
                            type="button"
                            aria-label="Close"
                            onClick={() => setSelectedUser(null)}
                            className="absolute top-2 right-3 text-gray-500 hover:text-black"
                        >
                            ✕
                        </button>

                        <div className="flex justify-between items-center mb-2">
                            <strong>First name</strong>
                            <div>{selectedUser.firstName}</div>
                        </div>
                        <div className="flex justify-between items-center mb-2">
                            <strong>Last name</strong>
                            <div>{selectedUser.secondName}</div>
                        </div>
                        <div className="flex justify-between items-center mb-2">
                            <strong>Email</strong>
                            <div>{selectedUser.email}</div>
                        </div>
                        <div className="flex justify-between items-center mb-2">
                            <strong>Comments</strong>
                            <div>{selectedUser.comments}</div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}