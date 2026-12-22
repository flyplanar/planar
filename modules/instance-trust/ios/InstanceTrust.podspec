Pod::Spec.new do |s|
  s.name           = 'InstanceTrust'
  s.version        = '1.0.0'
  s.summary        = 'Requests to a self-hosted Planar instance whose certificate the user accepted'
  s.license        = 'MIT'
  s.author         = 'hugofnm'
  s.homepage       = 'https://github.com/metrixmedia/planar'
  s.platforms      = { :ios => '17.0' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
