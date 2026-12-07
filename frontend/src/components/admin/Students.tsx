import { useState } from "react";
import { getUsers, addUser, deleteUser, updateUser, getUserEnrollments } from "../../services/userService";
import { enroll, unenroll } from "../../services/courseService";
import { useCrud } from "../../hooks/useCrud";
import { useListQuery } from "../../hooks/useListQuery";
import type { UserListItem, UsersProps, Course, UserEnrollment, CreateUserBody, UpdateUserBody, UserForm, UserListQuery } from "../../types";
import { isBlank, userFormError } from "../../lib/validation";
import { showError } from "../../lib/errors";
import CrudList from "./CrudList";
import { ListHeader, Pager } from "./ListControls";
import CrudModal from "./CrudModal";
import bin from "../../../assets/bin.png";

const EMPTY_USER: UserForm = {
    firstName: "",
    secondName: "",
    email: "",
    password: "",
    comments: ""
}

export default function Students({ token, courses, refreshUsers, variant = "full", selection }: UsersProps) {
    const [editForm, setEditForm] = useState<UserForm>({});
    const [selectedCourseId, setSelectedCourseId] = useState("");
    const [addForm, setAddForm] = useState<UserForm>({});
    const [add, setAdd] = useState(false);

    const { listRef, ...list } = useListQuery<UserListQuery>({ role: "student" }, variant);

    const {
        items: users,
        meta,
        selectedItem: selectedUser,
        setSelectedItem: setSelectedUser,
        addItem,
        updateItem,
        deleteItem,
        refresh
    } = useCrud<UserListItem, CreateUserBody, UpdateUserBody, UserListQuery>({
        token,
        getAll: getUsers,
        query: list.query,
        create: addUser,
        update: updateUser,
        remove: deleteUser
    });

    async function handleAddUser() {
        if (!token || !addForm) return;

        const problem = userFormError(addForm, { requirePassword: true });
        if (problem) {
            alert(problem);
            return;
        }
        const { firstName, secondName, email, password, role, comments } = addForm;

        try {
            // A blank comment is left out: the API takes no comment, not an empty one.
            await addItem({
                firstName: firstName!.trim(),
                secondName: secondName!.trim(),
                email: email!.trim(),
                password: password!,
                role,
                comments: isBlank(comments) ? undefined : comments
            });
            await refreshUsers();
            setAdd(false);
        } catch (err) {
            showError(err);
        }
    }

    async function handleDeleteUser(userId: number) {
        if (!token) return;
        if (confirm("Are you sure you want to delete this student?")) {
            try {
                await deleteItem(userId);
                await refreshUsers();
            } catch (err) {
                showError(err);
            }
        }
        else
            return;
    }

    async function handleUpdateUser(userId: number) {
        if (!token || !editForm) return;

        const problem = userFormError(editForm, { requirePassword: false });
        if (problem) {
            alert(problem);
            return;
        }
        const { firstName, secondName, email, comments } = editForm;

        try {
            // Enrollments are saved through their own endpoints; a blank comment clears it.
            await updateItem(userId, {
                firstName: firstName!.trim(),
                secondName: secondName!.trim(),
                email: email!.trim(),
                comments: isBlank(comments) ? null : comments
            });
            await refreshUsers();
            setSelectedUser(null);
        } catch (err) {
            showError(err);
        }
    }

    /** Enrolls the student and reports whether it worked, so the caller only shows saved enrollments. */
    async function handleEnroll(courseId: number, userId: number): Promise<boolean> {
        if (!token) return false;

        try {
            await enroll(token, courseId, userId);
            return true;
        } catch (err) {
            showError(err);
            return false;
        }
    }

    async function handleGetEnrollments(userId: number) {
        if (!token) return;

        try {
            const result = await getUserEnrollments(token, userId);
            setEditForm(prev => ({
                ...prev!,
                enrollments: result.data.map((e: UserEnrollment) => e.course)
            }));
        } catch (err) {
            showError(err);
        }
    }

    async function handleUnenroll(courseId: number, studentId: number) {
        if (!token) return;

        try {
            await unenroll(token, courseId, studentId);

        } catch (err) {
            showError(err);
        }
    }


    const pager = <Pager meta={meta} page={list.page} onPageChange={list.setPage} variant={variant} />;

    return (
        <div className="flex flex-col flex-1 min-h-0">
            <ListHeader
                title="Students"
                onAdd={() => {
                    setAddForm({
                        firstName: EMPTY_USER.firstName,
                        secondName: EMPTY_USER.secondName,
                        email: EMPTY_USER.email,
                        password: EMPTY_USER.password,
                        comments: EMPTY_USER.comments ?? ""
                    });
                    setAdd(true);
                }}
                search={list.search}
                onSearchChange={list.setSearch}
                searchPlaceholder="Search name or email"
                variant={variant}
                pager={variant === "compact" ? pager : undefined}
            />
            <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto">
                <CrudList<UserListItem>
                    items={users}
                    getKey={(u) => u.id}
                    renderLabel={(u) =>
                        `${u.secondName}, ${u.firstName}`
                    }
                    columns={[
                        { header: "Email", render: (u) => u.email },
                        { header: "Courses", render: (u) => u.enrollmentCount }
                    ]}
                    onEdit={(user) => {
                        setSelectedUser(user);
                        setEditForm({
                            firstName: user.firstName,
                            secondName: user.secondName,
                            email: user.email,
                            comments: user.comments ?? "",
                            enrollments: []
                        });
                        void handleGetEnrollments(user.id);
                    }}
                    onDelete={handleDeleteUser}
                    dense={variant === "compact"}
                    selection={variant === "compact" ? selection : undefined}
                />
            </div>
            {variant === "full" && pager}
            <CrudModal
                open={!!add}
                onClose={() => setAdd(false)}
                onSave={() =>
                    handleAddUser()
                }
            >
                {/* First name */}
                <p className="flex justify-between items-center mb-2">
                    <strong>First name</strong>
                    <input
                        value={addForm.firstName || ""}
                        onChange={(e) =>
                            setAddForm(prev => ({
                                ...prev!,
                                firstName: e.target.value
                            }))
                        }
                        className="border border-gray-200 rounded p-1 w-64"
                    />
                </p>

                {/* Last name */}
                <p className="flex justify-between items-center mb-2">
                    <strong>Last name</strong>
                    <input
                        value={addForm.secondName || ""}
                        onChange={(e) =>
                            setAddForm(prev => ({
                                ...prev!,
                                secondName: e.target.value
                            }))
                        }
                        className="border border-gray-200 rounded p-1 w-64"
                    />
                </p>

                {/* Email */}
                <p className="flex justify-between items-center mb-2">
                    <strong>Email</strong>
                    <input
                        type="email"
                        value={addForm.email || ""}
                        onChange={(e) =>
                            setAddForm(prev => ({
                                ...prev!,
                                email: e.target.value
                            }))
                        }
                        className="border border-gray-200 rounded p-1 w-64"
                    />
                </p>

                {/* Password */}
                <p className="flex justify-between items-center mb-2">
                    <strong>Password</strong>
                    <input
                        type="password"
                        value={addForm.password || ""}
                        onChange={(e) =>
                            setAddForm(prev => ({
                                ...prev!,
                                password: e.target.value
                            }))
                        }
                        className="border border-gray-200 rounded p-1 w-64"
                    />
                </p>

                {/* Comments */}
                <p className="flex justify-between items-center mb-3">
                    <strong>Comments</strong>
                    <textarea
                        value={addForm.comments || ""}
                        onChange={(e) =>
                            setAddForm(prev => ({
                                ...prev!,
                                comments: e.target.value
                            }))
                        }
                        className="border border-gray-200 rounded p-1 w-64"
                    />
                </p>
            </CrudModal>
            <CrudModal
                open={!!selectedUser}
                onClose={() => {
                    // Enrollments save as they're made, so the list's counts may have changed.
                    setSelectedUser(null);
                    void refresh();
                }}
                onSave={() =>
                    handleUpdateUser(selectedUser!.id)
                }
            >
                {/* First name */}
                <p className="flex justify-between items-center mb-2">
                    <strong>First name</strong>
                    <input
                        value={editForm.firstName || ""}
                        onChange={(e) =>
                            setEditForm(prev => ({
                                ...prev!,
                                firstName: e.target.value
                            }))
                        }
                        className="border border-gray-200 rounded p-1 w-64"
                    />
                </p>

                {/* Last name */}
                <p className="flex justify-between items-center mb-2">
                    <strong>Last name</strong>
                    <input
                        value={editForm.secondName || ""}
                        onChange={(e) =>
                            setEditForm(prev => ({
                                ...prev!,
                                secondName: e.target.value
                            }))
                        }
                        className="border border-gray-200 rounded p-1 w-64"
                    />
                </p>

                {/* Email */}
                <p className="flex justify-between items-center mb-2">
                    <strong>Email</strong>
                    <input
                        type="email"
                        value={editForm.email || ""}
                        onChange={(e) =>
                            setEditForm(prev => ({
                                ...prev!,
                                email: e.target.value
                            }))
                        }
                        className="border border-gray-200 rounded p-1 w-64"
                    />
                </p>

                {/* Comments */}
                <p className="flex justify-between items-center mb-3">
                    <strong>Comments</strong>
                    <textarea
                        value={editForm.comments || ""}
                        onChange={(e) =>
                            setEditForm(prev => ({
                                ...prev!,
                                comments: e.target.value
                            }))
                        }
                        className="border border-gray-200 rounded p-1 w-64"
                    />
                </p>

                {/* Enrollments */}
                <div className="mb-2">
                    <strong>Enrollments</strong>

                    {/* Add course */}
                    <div className="flex gap-2 mt-2 mb-2">
                        <select
                            value={selectedCourseId}
                            onChange={(e) =>
                                setSelectedCourseId(e.target.value)
                            }
                            className="border rounded p-1 flex-1"
                        >
                            <option value="">Select course</option>

                            {courses
                                .filter(course => !editForm.enrollments?.some(e => e.id === course.id))
                                .map(course => (
                                <option
                                    key={course.id}
                                    value={course.id}
                                >
                                    {course.title}
                                </option>
                            ))}
                        </select>

                        <button
                            type="button"
                            onClick={async () => {
                                const course = courses.find(
                                    (c: Course) => c.id === Number(selectedCourseId)
                                );

                                if (!course) return;
                                if (editForm.enrollments?.some(e => e.id === course.id)) return;

                                setSelectedCourseId("");
                                if (!(await handleEnroll(course.id, selectedUser!.id))) return;

                                setEditForm(prev => ({
                                    ...prev!,
                                    enrollments: [
                                        ...(prev?.enrollments ?? []),
                                        course,
                                    ],
                                }));
                            }}
                        >
                            ➕
                        </button>
                    </div>

                    {editForm.enrollments?.map(course => (
                        <div
                            key={course.id}
                            className="flex justify-between items-center border-gray-200 rounded p-1 mb-1"
                        >
                            <span>{course.title}</span>

                            <button
                                type="button"
                                onClick={() => {
                                    setEditForm(prev => ({
                                        ...prev!,
                                        enrollments:
                                            prev?.enrollments?.filter(
                                                c => c.id !== course.id
                                            ) ?? [],
                                    }));

                                    handleUnenroll(course.id, selectedUser!.id);
                                }}
                            >
                                <img
                                    src={bin} alt="Delete" 
                                    className="w-5 h-5 cursor-pointer hover:opacity-70" 
                                />
                            </button>
                        </div>
                    ))}
                </div>
            </CrudModal>
        </div>
    );
}