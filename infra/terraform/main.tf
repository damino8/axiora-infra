terraform {
  required_providers {
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "~> 2.30"
    }
  }
}

provider "kubernetes" {
  config_path    = "~/.kube/config"
  config_context = "k3d-axiora"
}

variable "replicas" {
  type    = number
  default = 2
}

variable "image" {
  type    = string
  default = "axiora-web:local"
}

resource "kubernetes_namespace" "axiora" {
  metadata {
    name = "axiora"
  }
}

resource "kubernetes_deployment" "web" {
  lifecycle {
    ignore_changes = [spec[0].replicas]
  }

  metadata {
    name      = "axiora-web"
    namespace = kubernetes_namespace.axiora.metadata[0].name
    labels    = { app = "axiora-web" }
  }
  spec {
    replicas = var.replicas
    selector {
      match_labels = { app = "axiora-web" }
    }
    template {
      metadata {
        labels = { app = "axiora-web" }
      }
      spec {
        security_context {
          run_as_non_root = true
          run_as_user     = 101
          run_as_group    = 101
          seccomp_profile {
            type = "RuntimeDefault"
          }
        }
        volume {
          name = "tmp"
          empty_dir {}
        }
        volume {
          name = "cache"
          empty_dir {}
        }
        volume {
          name = "run"
          empty_dir {}
        }
        container {
          name              = "web"
          image             = var.image
          image_pull_policy = "Never"
          port {
            container_port = 8080
          }
          readiness_probe {
            http_get {
              path = "/"
              port = 8080
            }
            initial_delay_seconds = 3
            period_seconds        = 10
          }
          resources {
            requests = { cpu = "50m", memory = "64Mi" }
            limits   = { cpu = "250m", memory = "256Mi" }
          }
          security_context {
            run_as_non_root            = true
            read_only_root_filesystem  = true
            allow_privilege_escalation = false
            seccomp_profile {
              type = "RuntimeDefault"
            }
            capabilities {
              drop = ["ALL"]
            }
          }
          volume_mount {
            name       = "tmp"
            mount_path = "/tmp"
          }
          volume_mount {
            name       = "cache"
            mount_path = "/var/cache/nginx"
          }
          volume_mount {
            name       = "run"
            mount_path = "/var/run"
          }
        }
      }
    }
  }
}

resource "kubernetes_service" "web" {
  metadata {
    name      = "axiora-web"
    namespace = kubernetes_namespace.axiora.metadata[0].name
  }
  spec {
    selector = { app = "axiora-web" }
    port {
      port        = 80
      target_port = 8080
    }
  }
}

resource "kubernetes_ingress_v1" "web" {
  metadata {
    name      = "axiora-web"
    namespace = kubernetes_namespace.axiora.metadata[0].name
  }
  spec {
    rule {
      http {
        path {
          path      = "/"
          path_type = "Prefix"
          backend {
            service {
              name = kubernetes_service.web.metadata[0].name
              port {
                number = 80
              }
            }
          }
        }
      }
    }
  }
}
