import { Braces, Settings2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { CopyField, Panel } from "./WorkspaceUI";

const userId = "<account ID>";
const deviceId = "<installation ID>";
const examples = [
  {
    label: "Register iOS",
    data: {
      action: "register",
      provider: "apns",
      deviceId,
      token: "<APNs token>",
      userId,
    },
  },
  {
    label: "Register Android",
    data: {
      action: "register",
      provider: "fcm",
      deviceId,
      token: "<FCM token>",
      userId,
    },
  },
  {
    label: "Send to a user",
    data: {
      action: "sendUser",
      userId,
      title: "Update",
      body: "Open the app.",
      requestId: "<UUID>",
    },
  },
  {
    label: "Check a receipt",
    data: { action: "receipt", requestId: "<delivery UUID>" },
  },
  {
    label: "Unregister a device",
    data: { action: "unregister", userId, deviceId },
  },
];

function Examples() {
  const [sample, setSample] = useState(examples[0]);
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" size="lg" />}>
        <Braces data-icon="inline-start" />
        Request examples
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Connect your backend</DialogTitle>
          <DialogDescription>
            Use POST with JSON from your server. Keep the key off the device and
            derive the user ID from the signed-in session.
          </DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <CopyField
            label="Authorization header"
            value="Authorization: Bearer <server key>"
          />
          <Field>
            <FieldLabel htmlFor="push-example">Request</FieldLabel>
            <Select
              value={sample.label}
              onValueChange={(label) =>
                setSample(
                  examples.find((e) => e.label === label) ?? examples[0],
                )
              }
            >
              <SelectTrigger id="push-example" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {examples.map((e) => (
                    <SelectItem key={e.label} value={e.label}>
                      {e.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <CopyField
            key={sample.label}
            label="JSON body"
            value={JSON.stringify(sample.data, null, 2)}
            multiline
          />
          <p className="text-sm text-muted-foreground">
            {sample.data.action === "register"
              ? "Register only after the user grants permission."
              : sample.data.action === "sendUser"
                ? "This targets every registered device for that user. Reuse an ID only when retrying the same event."
                : sample.data.action === "receipt"
                  ? "Check each delivery ID returned by the send request."
                  : "Unregister the installation before signing out."}
          </p>
        </FieldGroup>
      </DialogContent>
    </Dialog>
  );
}

export function ProviderGuide() {
  return (
    <Tabs defaultValue="ios">
      <TabsList aria-label="Provider instructions">
        <TabsTrigger value="ios">iOS · APNs</TabsTrigger>
        <TabsTrigger value="android">Android · FCM</TabsTrigger>
      </TabsList>
      <TabsContent value="ios">
        <p className="text-sm leading-5">
          Add the signing key, key ID, Apple Team ID and bundle ID. Match
          sandbox or production to the signed app.
        </p>
      </TabsContent>
      <TabsContent value="android">
        <p className="text-sm leading-5">
          Add the Firebase project ID and a service account allowed to send FCM
          messages.
        </p>
      </TabsContent>
    </Tabs>
  );
}

export function PushSetup({ app }: { app: { id: string } }) {
  return (
    <Panel title="Project setup" icon={Settings2} action={<Examples />}>
      <FieldGroup>
        <CopyField label="Project ID" value={app.id} />
        <CopyField label="Worker secret name" value="NATIVE_PUSH_PROJECTS" />
        <p className="text-sm leading-5 text-muted-foreground">
          In the private push Worker, store credentials under this project ID in
          the secret above.
        </p>
        <CopyField
          label="POST endpoint"
          value={location.origin + "/api/auth/push"}
        />
      </FieldGroup>
    </Panel>
  );
}
