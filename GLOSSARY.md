# EZADT

EZADT turns Windows installers into packages that Intune can deploy with PSAppDeployToolkit (PSADT).

## Language

**Project**:
The settings and original files for one package, saved so that EZADT can reopen and edit them.
_Avoid_: EZADT project, saved settings, manifest

**Source ZIP**:
The download that contains a project and the PSADT files generated from it. Screens can say "PSADT source ZIP" where people need to recognise the file.
_Avoid_: project ZIP

**Active detection rule**:
The check Intune uses to decide whether the app is installed. While an MSI patch is selected, the product code and minimum patched version take precedence over the detection choice saved in the **Project**.
