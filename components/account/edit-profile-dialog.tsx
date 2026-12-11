"use client";

import { Camera, RotateCcw, User } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { identiconDataUri } from "@/lib/profile/identicon";
import { useProfileStore } from "@/lib/profile/store";
import { useActiveProfile } from "@/lib/profile/use-profile";

const MAX_NAME = 48;
const MAX_AVATAR_BYTES = 256 * 1024; // 256 KB

export function EditProfileDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const profile = useActiveProfile();
  const setDisplayName = useProfileStore((s) => s.setDisplayName);
  const setAvatar = useProfileStore((s) => s.setAvatar);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState(profile?.displayName ?? "");
  const [avatarPreview, setAvatarPreview] = useState(profile?.avatar ?? "");

  useEffect(() => {
    if (open && profile) {
      setName(profile.displayName);
      setAvatarPreview(profile.avatar);
    }
  }, [open, profile]);

  if (!profile) return null;

  const identicon = identiconDataUri(profile.arcAddress, 96);
  const shown = avatarPreview || identicon;

  async function onPickFile(file: File) {
    if (file.size > MAX_AVATAR_BYTES) {
      toast.error("Avatar must be 256 KB or smaller.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result === "string") {
        setAvatarPreview(result);
      }
    };
    reader.onerror = () => toast.error("Could not read image.");
    reader.readAsDataURL(file);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit profile</DialogTitle>
          <DialogDescription>
            Your display name and avatar are stored locally in this browser against your Arc address.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={shown} alt="" className="h-16 w-16 rounded-full border border-border" />
          <div className="flex flex-col gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileRef.current?.click()}
            >
              <Camera className="h-4 w-4" /> Upload avatar
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setAvatarPreview("")}
              disabled={!avatarPreview}
            >
              <RotateCcw className="h-4 w-4" /> Use identicon
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/svg+xml,image/webp"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void onPickFile(file);
                event.target.value = "";
              }}
            />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="profile-name">
            Display name
          </label>
          <Input
            id="profile-name"
            maxLength={MAX_NAME}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={`Name for ${profile.arcAddress.slice(0, 6)}…`}
          />
          <p className="text-[11px] text-muted-foreground">
            {name.length}/{MAX_NAME} characters. Leave blank to show your shortened Arc address.
          </p>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => {
              setDisplayName(name.trim());
              setAvatar(avatarPreview);
              toast.success("Profile updated.");
              onOpenChange(false);
            }}
          >
            <User className="h-4 w-4" /> Save profile
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
