import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, vi } from "vitest";
import { AccountSettings } from "@/components/AccountSettings";
import { changePassword, deleteAccount, updateProfile } from "@/lib/api";
import { demoUser } from "@/test/fixtures";

vi.mock("@/lib/api", () => ({
  changePassword: vi.fn(),
  deleteAccount: vi.fn(),
  updateProfile: vi.fn(),
}));

const renderSettings = () => {
  const props = {
    onUserChange: vi.fn(),
    onAccountDeleted: vi.fn(),
    onClose: vi.fn(),
  };
  render(<AccountSettings user={demoUser} {...props} />);
  return props;
};

const section = (name: string) => screen.getByRole("region", { name });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe("AccountSettings", () => {
  it("saves the display name", async () => {
    vi.mocked(updateProfile).mockResolvedValue({ ...demoUser, displayName: "Dana" });
    const { onUserChange } = renderSettings();

    const input = screen.getByLabelText("Display name");
    await userEvent.clear(input);
    await userEvent.type(input, "  Dana ");
    await userEvent.click(screen.getByRole("button", { name: "Save profile" }));

    expect(updateProfile).toHaveBeenCalledWith({ displayName: "Dana" });
    expect(onUserChange).toHaveBeenCalledWith({ ...demoUser, displayName: "Dana" });
    expect(within(section("Profile")).getByRole("status")).toHaveTextContent("Profile saved.");
  });

  it("chooses day, night, or system colors", async () => {
    vi.mocked(updateProfile).mockImplementation(async (changes) => ({ ...demoUser, ...changes }));
    renderSettings();

    expect(screen.getByRole("radio", { name: /Match system/ })).toBeChecked();
    await userEvent.click(screen.getByRole("radio", { name: /Night/ }));

    expect(screen.getByRole("radio", { name: /Night/ })).toBeChecked();
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(updateProfile).toHaveBeenCalledWith({ theme: "dark" });

    await userEvent.click(screen.getByRole("radio", { name: /Day/ }));
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem("pm-theme")).toBe("light");
  });

  it("reports a failure to save the theme", async () => {
    vi.mocked(updateProfile).mockRejectedValue(new Error("Offline"));
    renderSettings();

    await userEvent.click(screen.getByRole("radio", { name: /Night/ }));

    expect(await within(section("Appearance")).findByRole("alert")).toHaveTextContent("Offline");
  });

  it("changes the password and reports errors", async () => {
    vi.mocked(changePassword)
      .mockRejectedValueOnce(new Error("Current password is incorrect."))
      .mockResolvedValueOnce(undefined);
    renderSettings();
    const passwordSection = section("Password");

    await userEvent.type(within(passwordSection).getByLabelText("Current password"), "wrong");
    await userEvent.type(within(passwordSection).getByLabelText("New password"), "new-password");
    await userEvent.click(within(passwordSection).getByRole("button", { name: "Change password" }));
    expect(await within(passwordSection).findByRole("alert")).toHaveTextContent(
      "Current password is incorrect."
    );

    await userEvent.clear(within(passwordSection).getByLabelText("Current password"));
    await userEvent.type(within(passwordSection).getByLabelText("Current password"), "password");
    await userEvent.click(within(passwordSection).getByRole("button", { name: "Change password" }));

    expect(changePassword).toHaveBeenLastCalledWith("password", "new-password");
    expect(await within(passwordSection).findByRole("status")).toHaveTextContent("Password changed.");
    expect(within(passwordSection).getByLabelText("New password")).toHaveValue("");
  });

  it("deletes the account only after confirmation", async () => {
    vi.mocked(deleteAccount).mockResolvedValue(undefined);
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const { onAccountDeleted } = renderSettings();
    const deleteSection = section("Delete account");

    await userEvent.type(within(deleteSection).getByLabelText("Confirm with your password"), "password");
    await userEvent.click(within(deleteSection).getByRole("button", { name: "Delete account" }));
    expect(deleteAccount).not.toHaveBeenCalled();

    await userEvent.click(within(deleteSection).getByRole("button", { name: "Delete account" }));
    expect(deleteAccount).toHaveBeenCalledWith("password");
    expect(onAccountDeleted).toHaveBeenCalledOnce();
    confirm.mockRestore();
  });

  it("shows an error when account deletion fails", async () => {
    vi.mocked(deleteAccount).mockRejectedValue(new Error("Password is incorrect."));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { onAccountDeleted } = renderSettings();
    const deleteSection = section("Delete account");

    await userEvent.type(within(deleteSection).getByLabelText("Confirm with your password"), "nope");
    await userEvent.click(within(deleteSection).getByRole("button", { name: "Delete account" }));

    expect(await within(deleteSection).findByRole("alert")).toHaveTextContent("Password is incorrect.");
    expect(onAccountDeleted).not.toHaveBeenCalled();
  });
});
