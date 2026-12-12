@description('Sibling Win11 VM for Hello/passkey. Keep old vm-kabu-aqua until cutover is proven.')
param vmName string = 'vm-kabu-aqua-w11'

@description('Admin username')
param adminUsername string = 'aquaadmin'

@secure()
@description('Admin password — never commit')
param adminPassword string

@description('Japan East')
param location string = 'japaneast'

@description('B2s = 2 vCPU / 4GiB')
param vmSize string = 'Standard_B2s'

@description('CIDR allowed to RDP. Empty = Tailscale only')
param rdpAllowedCidr string = ''

param autoShutdownTime string = '1600'
param autoShutdownTimezone string = 'Tokyo Standard Time'
param osDiskSizeGb int = 127

@allowed([
  'Standard_LRS'
  'StandardSSD_LRS'
])
param osDiskSku string = 'Standard_LRS'

param createPublicIp bool = false

@description('Windows 11 Marketplace SKU (EN-US image; Japaneseize after deploy)')
@allowed([
  'win11-24h2-pro'
  'win11-25h2-pro'
  'win11-24h2-ent'
  'win11-25h2-ent'
])
param windows11Sku string = 'win11-24h2-pro'

param tags object = {
  app: 'aqua-kabu'
  purpose: 'kabu-station-host-win11'
  costCenter: 'personal-apps'
  schedule: 'market-hours-jst'
  successorOf: 'vm-kabu-aqua'
}

var vnetName = '${vmName}-vnet'
var nsgName = '${vmName}-nsg'
var nicName = '${vmName}-nic'
var pipName = '${vmName}-pip'
var subnetName = 'subnet-kabu'
var osDiskName = '${vmName}-osdisk'

resource vnet 'Microsoft.Network/virtualNetworks@2023-09-01' = {
  name: vnetName
  location: location
  tags: tags
  properties: {
    addressSpace: {
      addressPrefixes: [
        '10.61.0.0/16'
      ]
    }
    subnets: [
      {
        name: subnetName
        properties: {
          addressPrefix: '10.61.1.0/24'
          networkSecurityGroup: {
            id: nsg.id
          }
        }
      }
    ]
  }
}

resource nsg 'Microsoft.Network/networkSecurityGroups@2023-09-01' = {
  name: nsgName
  location: location
  tags: tags
  properties: {
    securityRules: concat(
      [
        {
          name: 'Deny-KabuApi-Internet'
          properties: {
            priority: 100
            direction: 'Inbound'
            access: 'Deny'
            protocol: 'Tcp'
            sourceAddressPrefix: 'Internet'
            sourcePortRange: '*'
            destinationAddressPrefix: '*'
            destinationPortRanges: [
              '18080'
              '18081'
            ]
            description: 'Never expose kabuステーション API to Internet'
          }
        }
        {
          name: 'Deny-RDP-Internet'
          properties: {
            priority: 110
            direction: 'Inbound'
            access: 'Deny'
            protocol: 'Tcp'
            sourceAddressPrefix: 'Internet'
            sourcePortRange: '*'
            destinationAddressPrefix: '*'
            destinationPortRange: '3389'
            description: 'Block RDP from Internet'
          }
        }
      ],
      empty(rdpAllowedCidr)
        ? []
        : [
            {
              name: 'Allow-RDP-FromTrustedIp'
              properties: {
                priority: 105
                direction: 'Inbound'
                access: 'Allow'
                protocol: 'Tcp'
                sourceAddressPrefix: rdpAllowedCidr
                sourcePortRange: '*'
                destinationAddressPrefix: '*'
                destinationPortRange: '3389'
                description: 'RDP only from Mickey trusted CIDR'
              }
            }
          ]
    )
  }
}

resource pip 'Microsoft.Network/publicIPAddresses@2023-09-01' = if (createPublicIp) {
  name: pipName
  location: location
  tags: tags
  sku: {
    name: 'Standard'
  }
  properties: {
    publicIPAllocationMethod: 'Static'
  }
}

resource nic 'Microsoft.Network/networkInterfaces@2023-09-01' = {
  name: nicName
  location: location
  tags: tags
  properties: {
    ipConfigurations: [
      {
        name: 'ipconfig1'
        properties: union(
          {
            subnet: {
              id: vnet.properties.subnets[0].id
            }
            privateIPAllocationMethod: 'Dynamic'
          },
          createPublicIp
            ? {
                publicIPAddress: {
                  id: pip!.id
                }
              }
            : {}
        )
      }
    ]
    networkSecurityGroup: {
      id: nsg.id
    }
  }
}

resource vm 'Microsoft.Compute/virtualMachines@2024-03-01' = {
  name: vmName
  location: location
  tags: tags
  properties: {
    hardwareProfile: {
      vmSize: vmSize
    }
    securityProfile: {
      securityType: 'TrustedLaunch'
      uefiSettings: {
        secureBootEnabled: true
        vTpmEnabled: true
      }
    }
    osProfile: {
      computerName: take(replace(vmName, '-', ''), 15)
      adminUsername: adminUsername
      adminPassword: adminPassword
      windowsConfiguration: {
        enableAutomaticUpdates: true
        provisionVMAgent: true
      }
    }
    storageProfile: {
      imageReference: {
        publisher: 'MicrosoftWindowsDesktop'
        offer: 'windows-11'
        sku: windows11Sku
        version: 'latest'
      }
      osDisk: {
        name: osDiskName
        createOption: 'FromImage'
        managedDisk: {
          storageAccountType: osDiskSku
        }
        diskSizeGB: osDiskSizeGb
      }
    }
    networkProfile: {
      networkInterfaces: [
        {
          id: nic.id
        }
      ]
    }
  }
}

resource shutdown 'Microsoft.DevTestLab/schedules@2018-09-15' = {
  name: 'shutdown-computevm-${vmName}'
  location: location
  properties: {
    status: 'Enabled'
    taskType: 'ComputeVmShutdownTask'
    dailyRecurrence: {
      time: autoShutdownTime
    }
    timeZoneId: autoShutdownTimezone
    targetResourceId: vm.id
    notificationSettings: {
      status: 'Disabled'
    }
  }
}

output vmId string = vm.id
output vmNameOut string = vmName
output publicIpAddress string = createPublicIp ? pip!.properties.ipAddress : 'none (Tailscale / private only)'
output nextSteps string = '1) Set-KabuVmJapanese.ps1  2) Windows Hello PIN  3) kabu passkey(Hello)  4) Install-KabuHost + Tailscale  5) cutover Automation to this VM  6) keep vm-kabu-aqua deallocated until proven'
